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

const ENTRADA_NAO_OPERACIONAL = /aporte|emprestimo|recurso proprio|capital proprio|financeira/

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
