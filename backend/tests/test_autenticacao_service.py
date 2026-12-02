"""Resolução do portador do token para o usuário do domínio.

Os testes de API injetam o usuário pronto (fixture `como`) e por isso nunca
passam por aqui. Mas é aqui que uma dessincronia entre o Keycloak e o banco é
barrada: token válido no IdP não basta, o usuário precisa existir, estar ativo e
não ter sido excluído nesta aplicação.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.seguranca import TokenVerificado
from app.exceptions.domain import NaoAutenticadoError
from app.models.acesso import ClinicaUsuario, Usuario
from app.repositories.usuario_repository import UsuarioRepository
from app.services.autenticacao_service import AutenticacaoService


def token_de(keycloak_id: uuid.UUID) -> TokenVerificado:
    return TokenVerificado(
        sub=keycloak_id,
        email="qualquer@clinicateste.com.br",
        nome_de_usuario="qualquer@clinicateste.com.br",
        cliente_de_origem="fisioagenda-web",
        papeis_de_realm=frozenset({"fisio-usuario"}),
    )


@pytest.fixture
def servico(sessao: AsyncSession) -> AutenticacaoService:
    return AutenticacaoService(UsuarioRepository(sessao))


async def test_token_de_quem_nao_existe_localmente_e_recusado(
    servico: AutenticacaoService,
) -> None:
    with pytest.raises(NaoAutenticadoError):
        await servico.resolver(token_de(uuid.uuid4()))


async def test_usuario_inativo_e_recusado(
    servico: AutenticacaoService, usuario_comum: Usuario, sessao: AsyncSession
) -> None:
    usuario_comum.ativo = False
    await sessao.flush()

    with pytest.raises(NaoAutenticadoError):
        await servico.resolver(token_de(usuario_comum.keycloak_id))


async def test_usuario_excluido_e_recusado_mesmo_com_token_valido(
    servico: AutenticacaoService, usuario_comum: Usuario, sessao: AsyncSession
) -> None:
    """O token emitido antes da exclusão continua assinado e dentro da validade."""
    usuario_comum.excluido_em = datetime.now(UTC)
    await sessao.flush()

    with pytest.raises(NaoAutenticadoError):
        await servico.resolver(token_de(usuario_comum.keycloak_id))


async def test_usuario_ativo_chega_com_os_vinculos_carregados(
    servico: AutenticacaoService,
    usuario_comum: Usuario,
    vinculo_admin: ClinicaUsuario,
    sessao: AsyncSession,
) -> None:
    """Os relacionamentos são `lazy="raise"`: a autorização por clínica só
    funciona se os vínculos vierem na mesma consulta."""
    sessao.add(vinculo_admin)
    await sessao.flush()
    sessao.expunge_all()

    principal = await servico.resolver(token_de(usuario_comum.keycloak_id))

    assert principal.usuario.public_id == usuario_comum.public_id
    assert [v.papel for v in principal.vinculos] == [vinculo_admin.papel]
    assert principal.vinculos[0].clinica.public_id is not None
