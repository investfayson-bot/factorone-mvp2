import type { SupabaseClient } from '@supabase/supabase-js'
import { proximaRecorrencia, somarMeses } from './regras'

/**
 * Cria as próximas ocorrências das contas fixas até o fim do mês que vem.
 * `recorrencia_proxima` preenchida = a sequência dessa linha já foi gerada (evita duplicar).
 */
export async function gerarContasRecorrentes(db: SupabaseClient, empresaId?: string): Promise<number> {
  const hoje = new Date().toISOString().slice(0, 10)
  const inicioMes = `${hoje.slice(0, 7)}-01`
  const proximoMes = somarMeses(inicioMes, 1)
  const [ano, mes] = proximoMes.split('-').map(Number)
  const horizonte = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10)
  let criadas = 0

  // Cada volta avança uma ocorrência por sequência; o limite cobre contas semanais.
  for (let volta = 0; volta < 12; volta++) {
    let q = db.from('contas_pagar').select('*')
      .eq('recorrente', true).is('recorrencia_proxima', null).neq('status', 'cancelada')
      .lte('data_vencimento', horizonte).limit(500)
    if (empresaId) q = q.eq('empresa_id', empresaId)
    const { data: contas, error } = await q
    if (error) throw new Error(error.message)

    let criadasNaVolta = 0
    for (const c of contas ?? []) {
      if (Number(c.parcelas || 1) > 1) continue
      let origem = String(c.data_vencimento)
      if (c.parcela_pai_id) {
        const { data: pai } = await db.from('contas_pagar').select('data_vencimento').eq('id', c.parcela_pai_id).maybeSingle()
        if (pai) origem = String(pai.data_vencimento)
      }
      const proxima = proximaRecorrencia(origem, c.recorrencia_tipo, String(c.data_vencimento), inicioMes)
      if (proxima > horizonte) continue

      const { data: reservada } = await db.from('contas_pagar')
        .update({ recorrencia_proxima: proxima }).eq('id', c.id).is('recorrencia_proxima', null).select('id')
      if (!reservada?.length) continue

      const { error: erro } = await db.from('contas_pagar').insert({
        empresa_id: c.empresa_id,
        descricao: c.descricao,
        fornecedor_nome: c.fornecedor_nome,
        fornecedor_documento: c.fornecedor_documento,
        categoria: c.categoria,
        centro_custo_id: c.centro_custo_id,
        veiculo_id: c.veiculo_id ?? null,
        valor: c.valor,
        data_emissao: hoje,
        data_vencimento: proxima,
        tipo_pagamento: c.tipo_pagamento,
        chave_pix: c.chave_pix,
        recorrente: true,
        recorrencia_tipo: c.recorrencia_tipo,
        observacoes: c.observacoes,
        parcelas: 1,
        parcela_atual: 1,
        parcela_pai_id: c.parcela_pai_id || c.id,
      })
      if (erro) {
        await db.from('contas_pagar').update({ recorrencia_proxima: null }).eq('id', c.id)
        continue
      }
      criadasNaVolta++
    }
    criadas += criadasNaVolta
    if (!criadasNaVolta) break
  }
  return criadas
}
