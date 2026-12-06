import { NextRequest, NextResponse } from 'next/server'
import { gerarParcelas, somarMeses } from '@/lib/financeiro/regras'
import { gerarContasRecorrentes } from '@/lib/financeiro/recorrencia'
import { getSupabaseUser, bloquearSeLeitura } from '@/lib/supabase-route'

export async function GET(req: NextRequest) {
  const { user, supabase } = await getSupabaseUser(req)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  const { searchParams } = new URL(req.url)
  const status = searchParams.get('status')
  const fornecedor = searchParams.get('fornecedor')
  const categoria = searchParams.get('categoria')
  const page = Number(searchParams.get('page') || '1')
  const pageSize = Math.min(Math.max(Number(searchParams.get('pageSize') || '20'), 1), 1000)
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1
  const { data: u } = await supabase.from('usuarios').select('empresa_id').eq('id', user.id).maybeSingle()
  const empresaId = (u?.empresa_id as string) || user.id
  let q = supabase.from('contas_pagar').select('*', { count: 'exact' }).eq('empresa_id', empresaId).order('data_vencimento', { ascending: true }).range(from, to)
  if (status && status !== 'todas') q = q.eq('status', status)
  if (fornecedor) q = q.ilike('fornecedor_nome', `%${fornecedor}%`)
  if (categoria) q = q.eq('categoria', categoria)
  const { data, error, count } = await q
  if (error) return NextResponse.json({ error: 'Erro ao processar solicitação' }, { status: 400 })
  return NextResponse.json({ data: data || [], pagination: { page, pageSize, total: count || 0 } })
}

export async function POST(req: NextRequest) {
  const { user, supabase } = await getSupabaseUser(req)
  if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  const bloqueio = await bloquearSeLeitura(supabase, user.id)
  if (bloqueio) return NextResponse.json({ error: `Papel ${bloqueio} é somente leitura` }, { status: 403 })
  const body = await req.json()
  const { data: u } = await supabase.from('usuarios').select('empresa_id').eq('id', user.id).maybeSingle()
  const empresaId = (u?.empresa_id as string) || user.id
  const parcelas = Number(body.parcelas || 1)
  const valor = Number(body.valor || 0)
  let veiculoId: string | null = null
  if (body.veiculo_id) {
    const { data: v } = await supabase.from('ativos').select('id').eq('id', body.veiculo_id).eq('empresa_id', empresaId).maybeSingle()
    if (!v) return NextResponse.json({ error: 'Veículo não encontrado' }, { status: 400 })
    veiculoId = v.id as string
  }
  const base = {
    veiculo_id: veiculoId,
    empresa_id: empresaId,
    descricao: body.descricao,
    fornecedor_nome: body.fornecedor_nome,
    fornecedor_documento: body.fornecedor_documento || null,
    categoria: body.categoria || 'Outros',
    centro_custo_id: body.centro_custo_id || null,
    data_emissao: body.data_emissao || new Date().toISOString().slice(0, 10),
    data_vencimento: body.data_vencimento,
    tipo_pagamento: body.tipo_pagamento || null,
    codigo_barras: body.codigo_barras || null,
    chave_pix: body.chave_pix || null,
    recorrente: Boolean(body.recorrente),
    recorrencia_tipo: body.recorrencia_tipo || null,
    observacoes: body.observacoes || null,
    comprovante_url: body.comprovante_url || null,
    parcelas,
  }
  // Financiamento em andamento: o valor informado é o de cada parcela ("2 de 60").
  if (body.parcela_inicial) {
    let lista
    try {
      lista = gerarParcelas(String(body.data_vencimento), Number(body.parcela_inicial), parcelas)
    } catch {
      return NextResponse.json({ error: 'Confira a parcela atual e o total' }, { status: 400 })
    }
    const { data, error } = await supabase.from('contas_pagar').insert(lista.map((p) => ({ ...base, ...p, valor, recorrente: false, recorrencia_tipo: null }))).select('*')
    if (error) return NextResponse.json({ error: 'Erro ao processar solicitação' }, { status: 400 })
    return NextResponse.json({ data })
  }
  if (parcelas <= 1) {
    const { data, error } = await supabase.from('contas_pagar').insert({ ...base, valor, parcela_atual: 1 }).select('*').single()
    if (error) return NextResponse.json({ error: 'Erro ao processar solicitação' }, { status: 400 })
    if (base.recorrente) await gerarContasRecorrentes(supabase, empresaId).catch(() => 0)
    return NextResponse.json({ data })
  }
  const valorParcela = valor / parcelas
  const inserts = Array.from({ length: parcelas }).map((_, i) => {
    return { ...base, valor: valorParcela, parcela_atual: i + 1, data_vencimento: somarMeses(body.data_vencimento, i) }
  })
  const { data, error } = await supabase.from('contas_pagar').insert(inserts).select('*')
  if (error) return NextResponse.json({ error: 'Erro ao processar solicitação' }, { status: 400 })
  return NextResponse.json({ data })
}
