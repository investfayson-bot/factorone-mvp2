import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseUser, bloquearSeLeitura } from '@/lib/supabase-route'
import { recalcularDREMes } from '@/lib/financeiro/recalcularDRE'
import { FORMAS_PAGAMENTO } from '@/lib/financeiro/regras'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, supabase } = await getSupabaseUser(req)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  const bloqueio = await bloquearSeLeitura(supabase, user.id)
  if (bloqueio) return NextResponse.json({ error: `Papel ${bloqueio} é somente leitura` }, { status: 403 })
  const { id } = await params
  const body = await req.json()
  const valorPago = Number(body.valor_pago || 0)
  const dataPg = body.data_pagamento || new Date().toISOString().slice(0, 10)
  const { data: conta } = await supabase.from('contas_pagar').select('*').eq('id', id).maybeSingle()
  if (!conta) return NextResponse.json({ error: 'Conta não encontrada' }, { status: 404 })
  if (!(valorPago > 0)) return NextResponse.json({ error: 'Informe o valor pago' }, { status: 400 })
  const forma = body.tipo_pagamento || conta.tipo_pagamento || null
  if (forma && !(FORMAS_PAGAMENTO as readonly string[]).includes(forma)) {
    return NextResponse.json({ error: 'Forma de pagamento inválida' }, { status: 400 })
  }
  const novoValorPago = Number(conta.valor_pago || 0) + valorPago
  const status = novoValorPago >= Number(conta.valor || 0) ? 'paga' : 'parcialmente_paga'
  // Atualiza a conta primeiro: se ela recusar, nada sai do caixa.
  const { error: erroConta } = await supabase.from('contas_pagar').update({
    valor_pago: novoValorPago,
    data_pagamento: dataPg,
    status,
    tipo_pagamento: forma,
    updated_at: new Date().toISOString(),
  }).eq('id', id)
  if (erroConta) return NextResponse.json({ error: 'Não foi possível registrar o pagamento' }, { status: 400 })
  const { data: tx, error: erroTx } = await supabase.from('transacoes').insert({
    empresa_id: conta.empresa_id,
    descricao: `Pagamento: ${conta.descricao}`,
    conta_pagar_id: conta.id,
    categoria: conta.categoria,
    tipo: 'saida',
    valor: valorPago,
    status: 'pago',
    data: dataPg,
  }).select('id').single()
  if (erroTx) {
    await supabase.from('contas_pagar').update({ valor_pago: conta.valor_pago, data_pagamento: conta.data_pagamento, status: conta.status }).eq('id', id)
    return NextResponse.json({ error: 'Não foi possível registrar a saída no caixa' }, { status: 400 })
  }
  await supabase.from('contas_pagar').update({ transaction_id: tx.id }).eq('id', id)
  await recalcularDREMes(conta.empresa_id as string, new Date(dataPg))
  return NextResponse.json({ success: true, status, valor_pago: novoValorPago })
}
