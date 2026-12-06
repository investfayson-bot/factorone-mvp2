'use client'

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { formatBRL, maskBRLInput, parseBRLInput } from '@/lib/currency-brl'
import { GRUPOS_GASTO, tipoGasto, valorEmAberto } from '@/lib/financeiro/regras'

type Conta = {
  id: string; descricao: string; fornecedor_nome: string; categoria: string; valor: number; valor_pago: number
  status: string; data_vencimento: string; recorrente: boolean; parcelas: number; parcela_atual: number
}
type Previsao = { aPagar: number; saldoPrevisto: number; faltaEm: string | null; linhas: (Conta & { saldo_depois: number })[] }
type Dados = {
  hoje: string; mes: string; saldo: number; saldoInicial: { valor: number; data: string } | null
  previsao: Previsao; semana: Previsao; contasDoMes: Conta[]
  gastos: { porTipo: Record<string, number>; porGrupo: Record<string, Record<string, number>> }
  porVeiculo: { veiculo_id: string; nome: string; placa: string | null; total: number; porCategoria: Record<string, number> }[]
}

const ORIGENS = [
  { categoria: 'Frete', rotulo: 'Entrada de frete / venda', tipo: 'entrada' },
  { categoria: 'Aporte', rotulo: 'Aporte (não é faturamento)', tipo: 'entrada' },
  { categoria: 'Empréstimo', rotulo: 'Empréstimo (não é faturamento)', tipo: 'entrada' },
  { categoria: 'Recurso próprio', rotulo: 'Dinheiro do próprio bolso', tipo: 'entrada' },
  { categoria: 'Saldo inicial', rotulo: 'Saldo inicial do caixa', tipo: 'entrada' },
  { categoria: 'Diesel', rotulo: 'Gasto: diesel', tipo: 'saida' },
  { categoria: 'Manutenção', rotulo: 'Gasto: manutenção', tipo: 'saida' },
  { categoria: 'Alimentação motorista', rotulo: 'Gasto: alimentação do motorista', tipo: 'saida' },
  { categoria: 'Ajuda de custo', rotulo: 'Gasto: ajuda de custo', tipo: 'saida' },
  { categoria: 'Outros', rotulo: 'Gasto: outros', tipo: 'saida' },
] as const

const dia = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const nome = (c: Conta) => `${c.descricao || c.fornecedor_nome}${c.parcelas > 1 ? ` (${c.parcela_atual}/${c.parcelas})` : ''}`
const hojeLocal = () => new Date().toLocaleDateString('en-CA')

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const t = data.session?.access_token
  return t ? { Authorization: `Bearer ${t}` } : {}
}

const grade = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 } as const

export default function CaixaPage() {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState('')
  const [mes, setMes] = useState(hojeLocal().slice(0, 7))
  const [origem, setOrigem] = useState<string>('Frete')
  const [valorMask, setValorMask] = useState('')
  const [data, setData] = useState(hojeLocal())
  const [descricao, setDescricao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [diaSel, setDiaSel] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setErro('')
    try {
      const r = await fetch(`/api/financeiro/caixa?mes=${mes}&hoje=${hojeLocal()}`, { headers: await authHeaders() })
      const j = await r.json()
      if (!r.ok) return setErro(j.error || 'Não foi possível carregar o caixa')
      setDados(j as Dados)
    } catch {
      setErro('Sem conexão. Tente novamente.')
    }
  }, [mes])

  useEffect(() => { void carregar() }, [carregar])

  async function lancar(e: React.FormEvent) {
    e.preventDefault()
    const valor = parseBRLInput(valorMask)
    const o = ORIGENS.find((x) => x.categoria === origem)!
    if (!valor) return setErro('Informe o valor')
    setSalvando(true)
    setErro('')
    try {
      const r = await fetch('/api/transacoes/criar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ descricao: descricao.trim() || o.rotulo, valor, tipo: o.tipo, data, categoria: o.categoria }),
      })
      if (!r.ok) return setErro((await r.json().catch(() => ({}))).error || 'Falha ao lançar')
      setValorMask('')
      setDescricao('')
      await carregar()
    } finally {
      setSalvando(false)
    }
  }

  if (!dados) {
    return (
      <div style={{ padding: 24, color: 'var(--mut)' }}>
        {erro ? <>{erro} <button className="btn-v2" onClick={() => void carregar()}>Tentar de novo</button></> : 'Carregando…'}
      </div>
    )
  }

  const { previsao, semana, gastos } = dados
  const negativo = previsao.saldoPrevisto < 0
  const [ano, m] = dados.mes.split('-').map(Number)
  const vazios = new Date(ano, m - 1, 1).getDay()
  const dias = Array.from({ length: new Date(ano, m, 0).getDate() }, (_, i) => `${dados.mes}-${String(i + 1).padStart(2, '0')}`)
  const doDia = (d: string) => dados.contasDoMes.filter((c) => c.data_vencimento === d && c.status !== 'cancelada')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 32 }}>
      {erro && <div role="alert" style={{ color: 'var(--neg)', fontSize: 13 }}>{erro}</div>}
      <div style={grade}>
        <div className="kpi-v2"><div className="l">Em caixa hoje</div><div className="v" style={{ color: dados.saldo < 0 ? 'var(--neg)' : undefined }}>{formatBRL(dados.saldo)}</div></div>
        <div className="kpi-v2 warn"><div className="l">A pagar até o fim do mês</div><div className="v">{formatBRL(previsao.aPagar)}</div></div>
        <div className={`kpi-v2${negativo ? ' neg' : ''}`}><div className="l">{negativo ? 'Vai faltar' : 'Deve sobrar'}</div><div className="v" style={{ color: negativo ? 'var(--neg)' : undefined }}>{formatBRL(previsao.saldoPrevisto)}</div></div>
      </div>
      {previsao.faltaEm && <div role="alert" className="card-v2" style={{ color: 'var(--neg)', fontWeight: 700 }}>O caixa fica negativo a partir de {dia(previsao.faltaEm)}. Ao cobrir a falta, lance abaixo de onde veio o dinheiro.</div>}
      {!dados.saldoInicial && <div className="card-v2" style={{ fontSize: 13 }}>Para o saldo bater com o banco, lance primeiro o <b>Saldo inicial do caixa</b>.</div>}

      <form className="card-v2" onSubmit={(e) => void lancar(e)} style={{ ...grade, alignItems: 'end' }}>
        <label className="form-label">O que é
          <select className="form-input" value={origem} onChange={(e) => setOrigem(e.target.value)}>
            {ORIGENS.map((o) => <option key={o.categoria} value={o.categoria}>{o.rotulo}</option>)}
          </select>
        </label>
        <label className="form-label">Valor<input className="form-input" inputMode="numeric" value={valorMask} onChange={(e) => setValorMask(maskBRLInput(e.target.value))} /></label>
        <label className="form-label">Data<input type="date" className="form-input" value={data} onChange={(e) => setData(e.target.value)} /></label>
        <label className="form-label">Descrição<input className="form-input" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Opcional" /></label>
        <button className="btn-v2 primary" disabled={salvando} style={{ minHeight: 40 }}>{salvando ? 'Salvando…' : 'Lançar'}</button>
      </form>

      <div className="card-v2">
        <b>Vence nos próximos 7 dias (e atrasadas): {formatBRL(semana.aPagar)}</b>
        {semana.linhas.length === 0 ? <div style={{ color: 'var(--mut)', marginTop: 8 }}>Nada vencendo.</div> : semana.linhas.map((c) => (
          <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}>
            <span><b style={{ color: c.data_vencimento < dados.hoje ? 'var(--neg)' : undefined }}>{dia(c.data_vencimento)}</b> {nome(c)}</span>
            <span style={{ textAlign: 'right' }}>{formatBRL(valorEmAberto(c.valor, c.valor_pago))}<br /><small style={{ color: c.saldo_depois < 0 ? 'var(--neg)' : 'var(--mut)' }}>sobra {formatBRL(c.saldo_depois)}</small></span>
          </div>
        ))}
      </div>

      <div className="card-v2">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <b>Calendário de vencimentos</b>
          <input type="month" className="form-input" style={{ width: 'auto' }} value={mes} onChange={(e) => { if (e.target.value) { setMes(e.target.value); setDiaSel(null) } }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4, marginTop: 10 }}>
          {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={i} style={{ textAlign: 'center', fontSize: 11, color: 'var(--mut)' }}>{d}</div>)}
          {Array.from({ length: vazios }, (_, i) => <div key={`v${i}`} />)}
          {dias.map((d) => {
            const lista = doDia(d)
            const aberto = lista.filter((c) => c.status !== 'paga')
            return (
              <button key={d} type="button" onClick={() => setDiaSel(d)} aria-label={`${dia(d)}: ${lista.length} conta(s)`}
                style={{ minHeight: 46, borderRadius: 8, cursor: 'pointer', fontSize: 12, background: 'var(--card)', color: 'var(--ink)', border: d === diaSel ? '2px solid var(--ink)' : d === dados.hoje ? '2px solid var(--acc-ink)' : '1px solid var(--line)' }}>
                {Number(d.slice(8))}
                {lista.length > 0 && <div style={{ fontWeight: 800, color: aberto.length === 0 ? 'var(--acc-ink)' : d < dados.hoje ? 'var(--neg)' : 'var(--warn)' }}>● {lista.length}</div>}
              </button>
            )
          })}
        </div>
        {diaSel && (doDia(diaSel).length === 0 ? <div style={{ color: 'var(--mut)', marginTop: 8 }}>Sem contas em {dia(diaSel)}.</div> : doDia(diaSel).map((c) => (
          <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 13 }}>
            <span>{nome(c)} · {c.status === 'paga' ? 'paga' : 'em aberto'}</span><span>{formatBRL(c.valor)}</span>
          </div>
        )))}
      </div>

      <div className="card-v2">
        <b>Relatório de contas do mês</b>
        <div style={{ ...grade, marginTop: 10 }}>
          <div className="kpi-v2"><div className="l">Fixas</div><div className="v">{formatBRL(gastos.porTipo.fixo)}</div></div>
          <div className="kpi-v2"><div className="l">Parcelas</div><div className="v">{formatBRL(gastos.porTipo.parcelado)}</div></div>
          <div className="kpi-v2"><div className="l">Variáveis</div><div className="v">{formatBRL(gastos.porTipo.variavel)}</div></div>
        </div>
        {GRUPOS_GASTO.filter((g) => gastos.porGrupo[g]).map((g) => (
          <div key={g} style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}><span>{g}</span><span>{formatBRL(Object.values(gastos.porGrupo[g]).reduce((s, v) => s + v, 0))}</span></div>
            {Object.entries(gastos.porGrupo[g]).map(([cat, v]) => <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--mut)', padding: '3px 0' }}><span>{cat}</span><span>{formatBRL(v)}</span></div>)}
          </div>
        ))}
        {dados.porVeiculo?.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 700 }}>Gasto por caminhão</div>
            {dados.porVeiculo.map((v) => (
              <div key={v.veiculo_id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}><span>{v.nome}{v.placa ? ` · ${v.placa}` : ''}</span><span>{formatBRL(v.total)}</span></div>
                {Object.entries(v.porCategoria).map(([cat, val]) => <div key={cat} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--mut)' }}><span>{cat}</span><span>{formatBRL(val)}</span></div>)}
              </div>
            ))}
          </div>
        )}
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table-v2">
            <thead><tr><th>Vencimento</th><th>Conta</th><th>Tipo</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead>
            <tbody>{dados.contasDoMes.filter((c) => c.status !== 'cancelada').map((c) => (
              <tr key={c.id}><td>{dia(c.data_vencimento)}</td><td>{nome(c)}</td><td>{{ fixo: 'Fixa', parcelado: 'Parcela', variavel: 'Variável' }[tipoGasto(c)]}</td><td className="num" style={{ textAlign: 'right' }}>{formatBRL(c.valor)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <button type="button" className="btn-v2" style={{ marginTop: 10 }} onClick={() => window.print()}>Imprimir / salvar PDF</button>
      </div>
    </div>
  )
}
