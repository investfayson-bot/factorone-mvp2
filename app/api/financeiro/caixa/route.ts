import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseUser } from '@/lib/supabase-route'
import { gastosPorVeiculo, preverCaixa, resumirGastos, saldoEmCaixa, somarMeses } from '@/lib/financeiro/regras'

export async function GET(req: NextRequest) {
  const { user, supabase } = await getSupabaseUser(req)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  const { data: u } = await supabase.from('usuarios').select('empresa_id').eq('id', user.id).maybeSingle()
  const empresaId = (u?.empresa_id as string) || user.id

  const params = new URL(req.url).searchParams
  const hojeParam = params.get('hoje') || ''
  const hoje = /^\d{4}-\d{2}-\d{2}$/.test(hojeParam) ? hojeParam : new Date().toISOString().slice(0, 10)
  const mesParam = params.get('mes') || ''
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(mesParam) ? mesParam : hoje.slice(0, 7)
  const inicio = `${mes}-01`
  const [ano, m] = mes.split('-').map(Number)
  const fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10)

  const txs: { tipo: string; valor: number; categoria: string | null; data: string }[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase.from('transacoes').select('tipo,valor,categoria,data')
      .eq('empresa_id', empresaId).lte('data', hoje).order('data').order('id').range(de, de + 999)
    if (error) return NextResponse.json({ error: 'Erro ao ler o caixa' }, { status: 500 })
    txs.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }

  const campos = 'id,veiculo_id,descricao,fornecedor_nome,categoria,valor,valor_pago,status,data_vencimento,recorrente,parcelas,parcela_atual'
  const [abertas, doMes] = await Promise.all([
    supabase.from('contas_pagar').select(campos).eq('empresa_id', empresaId)
      .in('status', ['pendente', 'vencida', 'parcialmente_paga']).lte('data_vencimento', somarMeses(hoje, 2)).order('data_vencimento').limit(1000),
    supabase.from('contas_pagar').select(campos).eq('empresa_id', empresaId)
      .gte('data_vencimento', inicio).lte('data_vencimento', fim).order('data_vencimento').limit(1000),
  ])
  if (abertas.error || doMes.error) return NextResponse.json({ error: 'Erro ao ler as contas' }, { status: 500 })
  const { data: veiculos } = await supabase.from('ativos').select('id,nome,placa').eq('empresa_id', empresaId).in('tipo_ativo', ['veiculo_leve', 'veiculo_pesado'])

  const caixa = saldoEmCaixa(txs, hoje)
  const fimDoMesAtual = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)), 0)).toISOString().slice(0, 10)
  const em7 = new Date(`${hoje}T00:00:00Z`)
  em7.setUTCDate(em7.getUTCDate() + 7)
  const semana = preverCaixa(caixa.saldo, abertas.data ?? [], em7.toISOString().slice(0, 10))

  return NextResponse.json({
    hoje, mes,
    ...caixa,
    previsao: preverCaixa(caixa.saldo, abertas.data ?? [], fimDoMesAtual),
    semana,
    contasDoMes: doMes.data ?? [],
    gastos: resumirGastos(doMes.data ?? []),
    porVeiculo: gastosPorVeiculo(doMes.data ?? [], veiculos ?? []),
  })
}
