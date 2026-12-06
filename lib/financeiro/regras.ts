// Regras puras de cálculo financeiro (sem acesso a banco). Testes: scripts/test-regras.mjs

/** Filtros de status que já não pesam no caixa futuro. */
export const STATUS_PAGAR_ENCERRADOS = '(paga,pago,cancelada)'
export const STATUS_RECEBER_ENCERRADOS = '(recebida,recebido,cancelada)'

type Tx = {
  id?: string
  tipo?: string | null
  valor?: number | string | null
  categoria?: string | null
  descricao?: string | null
  conta_pagar_id?: string | null
  conta_receber_id?: string | null
}

const normalizar = (s?: string | null) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const IMPOSTO_SOBRE_LUCRO = /irpj|csll|imposto de renda|imposto sobre (o )?lucro/

export const ehImpostoSobreLucro = (categoria?: string | null) => IMPOSTO_SOBRE_LUCRO.test(normalizar(categoria))

export const ehImposto = (categoria?: string | null) => normalizar(categoria).includes('impost') || ehImpostoSobreLucro(categoria)

/** Cada saída de imposto entra em um único lugar do DRE: dedução da receita ou IR/CSLL. */
export function separarImpostos(txs: Tx[]) {
  let deducoes = 0
  let impostosSobreLucro = 0
  for (const t of txs) {
    if (t.tipo !== 'saida' || !ehImposto(t.categoria)) continue
    if (ehImpostoSobreLucro(t.categoria)) impostosSobreLucro += Number(t.valor || 0)
    else deducoes += Number(t.valor || 0)
  }
  return { deducoes, impostosSobreLucro }
}

const ENTRADA_NAO_OPERACIONAL = /aporte|emprestimo|recurso proprio|capital proprio|financeira|saldo inicial/

export const ehReceitaOperacional = (t: Tx) => t.tipo === 'entrada' && !ENTRADA_NAO_OPERACIONAL.test(normalizar(t.categoria))

/** Histórico usado na média diária: exclui baixas de contas, que já são projetadas pela agenda. */
export function transacoesForaDasContas<T extends Tx>(txs: T[], idsDeBaixa: Set<string>): T[] {
  return txs.filter((t) =>
    !t.conta_pagar_id
    && !t.conta_receber_id
    && !(t.id && idsDeBaixa.has(t.id))
    && !/^(pagamento|recebimento): /.test(normalizar(t.descricao)))
}

export const valorEmAberto = (valor?: number | string | null, baixado?: number | string | null) =>
  Math.max(Number(valor || 0) - Number(baixado || 0), 0)

/** Soma meses a uma data AAAA-MM-DD; se o dia não existe no mês, usa o último dia. */
export function somarMeses(data: string, meses: number): string {
  const [ano, mes, dia] = data.slice(0, 10).split('-').map(Number)
  const ultimoDia = new Date(Date.UTC(ano, mes - 1 + meses + 1, 0)).getUTCDate()
  return new Date(Date.UTC(ano, mes - 1 + meses, Math.min(dia, ultimoDia))).toISOString().slice(0, 10)
}

// ---------- Contas, caixa e gastos ----------

export const FORMAS_PAGAMENTO = ['pix', 'debito', 'boleto', 'ted', 'cartao', 'dinheiro', 'outro'] as const

type Conta = {
  id?: string
  descricao?: string | null
  fornecedor_nome?: string | null
  categoria?: string | null
  valor?: number | string | null
  valor_pago?: number | string | null
  status?: string | null
  data_vencimento: string
  recorrente?: boolean | null
  parcelas?: number | null
  parcela_atual?: number | null
}

export type Parcela = { parcela_atual: number; data_vencimento: string }

/** Parcelas que faltam, da atual até a última, com vencimento mensal a partir da data informada. */
export function gerarParcelas(vencimento: string, atual: number, total: number): Parcela[] {
  if (!Number.isInteger(atual) || !Number.isInteger(total) || atual < 1 || total < atual || total > 480) {
    throw new Error('Parcela inválida')
  }
  return Array.from({ length: total - atual + 1 }, (_, i) => ({ parcela_atual: atual + i, data_vencimento: somarMeses(vencimento, i) }))
}

const MESES_POR_TIPO: Record<string, number> = { mensal: 1, trimestral: 3, anual: 12 }

/** n-ésima repetição contada da conta original, para o dia não "escorregar" depois de fevereiro. */
export function dataRecorrencia(origem: string, tipo: string | null | undefined, n: number): string {
  if (tipo === 'semanal') {
    const d = new Date(`${origem.slice(0, 10)}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + 7 * n)
    return d.toISOString().slice(0, 10)
  }
  return somarMeses(origem, (MESES_POR_TIPO[tipo || 'mensal'] ?? 1) * n)
}

/** Próxima repetição depois de `atual`, sem recriar períodos anteriores a `inicio`. */
export function proximaRecorrencia(origem: string, tipo: string | null | undefined, atual: string, inicio: string): string {
  let n = 1
  let data = dataRecorrencia(origem, tipo, n)
  while (data <= atual || data < inicio) data = dataRecorrencia(origem, tipo, ++n)
  return data
}

export type TipoGasto = 'parcelado' | 'fixo' | 'variavel'

export const tipoGasto = (c: Pick<Conta, 'recorrente' | 'parcelas'>): TipoGasto =>
  Number(c.parcelas || 1) > 1 ? 'parcelado' : c.recorrente ? 'fixo' : 'variavel'

export const GRUPOS_GASTO = ['Caminhão', 'Motorista', 'Impostos e encargos', 'Outros'] as const

export function grupoGasto(categoria?: string | null): (typeof GRUPOS_GASTO)[number] {
  const c = normalizar(categoria)
  if (/motorista|ajuda de custo/.test(c)) return 'Motorista'
  if (/fgts|inss|ipva/.test(c) || ehImposto(c)) return 'Impostos e encargos'
  if (/diesel|combustivel|manutencao|pneu|caminhao|pedagio/.test(c)) return 'Caminhão'
  return 'Outros'
}

type Movimento = Tx & { data?: string | null }

/** Saldo em caixa até `hoje`. Um lançamento "Saldo inicial" reinicia a contagem a partir da data dele. */
export function saldoEmCaixa(txs: Movimento[], hoje: string) {
  const validas = txs.filter((t) => String(t.data || '') <= hoje)
  const inicial = validas
    .filter((t) => normalizar(t.categoria) === 'saldo inicial')
    .sort((a, b) => String(a.data).localeCompare(String(b.data)))
    .pop()
  const base = inicial ? Number(inicial.valor || 0) * (inicial.tipo === 'saida' ? -1 : 1) : 0
  const saldo = validas.reduce((s, t) => {
    if (normalizar(t.categoria) === 'saldo inicial') return s
    if (inicial && String(t.data) < String(inicial.data)) return s
    return s + Number(t.valor || 0) * (t.tipo === 'entrada' ? 1 : -1)
  }, base)
  return { saldo: centavos(saldo), saldoInicial: inicial ? { valor: base, data: String(inicial.data) } : null }
}

const centavos = (n: number) => Math.round(n * 100) / 100

const emAberto = (c: Conta) => !['paga', 'pago', 'cancelada'].includes(String(c.status))

/** Quanto sobra (ou falta) pagando tudo que vence até `ate`, incluindo o que já venceu. */
export function preverCaixa(saldo: number, contas: Conta[], ate: string) {
  const fila = contas
    .filter((c) => emAberto(c) && c.data_vencimento <= ate)
    .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
  let corrente = saldo
  let faltaEm: string | null = null
  const linhas = fila.map((c) => {
    corrente = centavos(corrente - valorEmAberto(c.valor, c.valor_pago))
    if (corrente < 0 && !faltaEm) faltaEm = c.data_vencimento
    return { ...c, saldo_depois: corrente }
  })
  return { aPagar: centavos(saldo - corrente), saldoPrevisto: corrente, faltaEm: faltaEm as string | null, linhas }
}

/** Totais das contas do mês por tipo (fixo, parcelado, variável) e por grupo. */
export function resumirGastos(contas: Conta[]) {
  const porTipo: Record<TipoGasto, number> = { fixo: 0, parcelado: 0, variavel: 0 }
  const porGrupo: Record<string, Record<string, number>> = {}
  for (const c of contas) {
    if (c.status === 'cancelada') continue
    const v = Number(c.valor || 0)
    porTipo[tipoGasto(c)] = centavos(porTipo[tipoGasto(c)] + v)
    const g = grupoGasto(c.categoria)
    const cat = c.categoria || 'Outros'
    porGrupo[g] = porGrupo[g] || {}
    porGrupo[g][cat] = centavos((porGrupo[g][cat] || 0) + v)
  }
  return { porTipo, porGrupo }
}

// ---------- Logística ----------

type Viagem = { origem?: string | null; destino?: string | null; vazio?: boolean | null; valor_frete?: number | string | null; status?: string | null }

/** Viagens carregadas x vazias, total de CT-e e frete por trecho. Canceladas ficam de fora. */
export function resumirViagens(viagens: Viagem[]) {
  const validas = viagens.filter((v) => v.status !== 'cancelada')
  const vazias = validas.filter((v) => v.vazio).length
  const carregadas = validas.length - vazias
  const trechos = new Map<string, { trecho: string; viagens: number; frete: number }>()
  for (const v of validas) {
    if (v.vazio) continue
    const trecho = `${String(v.origem || '').trim()} → ${String(v.destino || '').trim()}`
    const t = trechos.get(trecho) ?? { trecho, viagens: 0, frete: 0 }
    t.viagens += 1
    t.frete = centavos(t.frete + Number(v.valor_frete || 0))
    trechos.set(trecho, t)
  }
  const porTrecho = Array.from(trechos.values()).sort((a, b) => b.frete - a.frete)
  return {
    carregadas,
    vazias,
    percentualVazias: validas.length ? Math.round((vazias / validas.length) * 1000) / 10 : 0,
    totalCte: centavos(porTrecho.reduce((s, t) => s + t.frete, 0)),
    porTrecho,
  }
}

// ---------- Gasto por caminhão ----------

type ContaVeiculo = { veiculo_id?: string | null; valor?: number | string | null; categoria?: string | null; status?: string | null }

/** Soma o gasto de cada veículo e por categoria. Contas sem veículo e canceladas ficam de fora. */
export function gastosPorVeiculo(contas: ContaVeiculo[], veiculos: { id: string; nome: string; placa?: string | null }[]) {
  const nomes = new Map(veiculos.map((v) => [v.id, v]))
  const mapa = new Map<string, { veiculo_id: string; nome: string; placa: string | null; total: number; porCategoria: Record<string, number> }>()
  for (const c of contas) {
    if (!c.veiculo_id || c.status === 'cancelada') continue
    const v = nomes.get(c.veiculo_id)
    const item = mapa.get(c.veiculo_id) ?? { veiculo_id: c.veiculo_id, nome: v?.nome ?? 'Veículo removido', placa: v?.placa ?? null, total: 0, porCategoria: {} }
    const valor = Number(c.valor || 0)
    const cat = c.categoria || 'Outros'
    item.total = centavos(item.total + valor)
    item.porCategoria[cat] = centavos((item.porCategoria[cat] || 0) + valor)
    mapa.set(c.veiculo_id, item)
  }
  return Array.from(mapa.values()).sort((a, b) => b.total - a.total)
}
