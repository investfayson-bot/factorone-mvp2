'use client'

import { useEffect, useState } from 'react'
import { maskBRLInput, parseBRLInput } from '@/lib/currency-brl'
import { supabase } from '@/lib/supabase'
import Modal from '@/components/ui/Modal'

type Props = { open: boolean; onClose: () => void; onSaved: () => void }

const CATS_PAGAR = [
  { label: 'Fornecedores',       icon: 'fa-boxes-stacked' },
  { label: 'Folha de Pagamento', icon: 'fa-users' },
  { label: 'Impostos',           icon: 'fa-landmark' },
  { label: 'Aluguel',            icon: 'fa-house' },
  { label: 'Serviços',           icon: 'fa-screwdriver-wrench' },
  { label: 'Materiais',          icon: 'fa-layer-group' },
  { label: 'Tarifas Bancárias',  icon: 'fa-building-columns' },
  { label: 'Diesel',             icon: 'fa-gas-pump' },
  { label: 'Manutenção',         icon: 'fa-wrench' },
  { label: 'Salário motorista',  icon: 'fa-id-card' },
  { label: 'Alimentação motorista', icon: 'fa-utensils' },
  { label: 'Ajuda de custo',     icon: 'fa-hand-holding-dollar' },
  { label: 'FGTS',               icon: 'fa-landmark' },
  { label: 'INSS',               icon: 'fa-landmark' },
  { label: 'Imposto municipal',  icon: 'fa-city' },
  { label: 'Seguro',             icon: 'fa-shield-halved' },
  { label: 'Contabilidade',      icon: 'fa-calculator' },
  { label: 'Prestação',          icon: 'fa-truck' },
  { label: 'Outros',             icon: 'fa-cube' },
]

export default function NovaContaPagarModal({ open, onClose, onSaved }: Props) {
  const [fornecedor, setFornecedor] = useState('')
  const [documento, setDocumento] = useState('')
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('Outros')
  const [valorMask, setValorMask] = useState('')
  const [emissao, setEmissao] = useState(new Date().toISOString().slice(0, 10))
  const [vencimento, setVencimento] = useState(new Date().toISOString().slice(0, 10))
  const [tipo, setTipo] = useState('pix')
  const [codigoBarras, setCodigoBarras] = useState('')
  const [chavePix, setChavePix] = useState('')
  const [parcelas, setParcelas] = useState(1)
  const [parcelaAtual, setParcelaAtual] = useState(1)
  const [recorrente, setRecorrente] = useState(false)
  const [recorrenciaTipo, setRecorrenciaTipo] = useState('mensal')
  const [obs, setObs] = useState('')
  const [veiculoId, setVeiculoId] = useState('')
  const [veiculos, setVeiculos] = useState<{ id: string; nome: string; placa: string | null }[]>([])

  useEffect(() => {
    if (!open) return
    void supabase.from('ativos').select('id,nome,placa').in('tipo_ativo', ['veiculo_leve', 'veiculo_pesado']).order('nome')
      .then(({ data }) => setVeiculos(data ?? []))
  }, [open])

  async function salvar() {
    const { data: sess } = await supabase.auth.getSession()
    const token = sess.session?.access_token
    const res = await fetch('/api/financeiro/pagar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        fornecedor_nome: fornecedor,
        fornecedor_documento: documento,
        descricao,
        categoria,
        veiculo_id: veiculoId || undefined,
        valor: parseBRLInput(valorMask),
        data_emissao: emissao,
        data_vencimento: vencimento,
        tipo_pagamento: tipo,
        codigo_barras: codigoBarras || null,
        chave_pix: chavePix || null,
        parcelas,
        parcela_inicial: parcelas > 1 ? parcelaAtual : undefined,
        recorrente,
        recorrencia_tipo: recorrente ? recorrenciaTipo : null,
        observacoes: obs,
      }),
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) return alert(payload.error || 'Falha ao salvar')
    onSaved()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova Conta a Pagar"
      size="lg"
      footer={
        <>
          <button className="btn-action btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-action" onClick={() => void salvar()}>Salvar</button>
        </>
      }
    >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <input className="form-input" placeholder="Fornecedor*" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} />
          <input className="form-input" placeholder="CNPJ/CPF fornecedor" value={documento} onChange={(e) => setDocumento(e.target.value)} />
          <input className="form-input" placeholder="Descrição*" value={descricao} onChange={(e) => setDescricao(e.target.value)} style={{ gridColumn: 'span 2' }} />
        </div>
        {veiculos.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <label className="form-label">Caminhão (opcional)</label>
            <select className="form-input" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">Sem caminhão</option>
              {veiculos.map((v) => <option key={v.id} value={v.id}>{v.nome}{v.placa ? ` · ${v.placa}` : ''}</option>)}
            </select>
          </div>
        )}
        <div style={{ marginBottom: 10 }}>
          <label className="form-label">Categoria</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: 7 }}>
            {CATS_PAGAR.map((c) => (
              <button key={c.label} type="button" onClick={() => setCategoria(c.label)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '9px 6px', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 600, border: categoria === c.label ? '2px solid var(--teal)' : '1px solid var(--gray-100)', background: categoria === c.label ? 'rgba(61,122,110,0.08)' : '#fafafa', color: categoria === c.label ? 'var(--teal)' : 'var(--gray-500)', transition: 'all 0.15s' }}>
                <i className={`fa-solid ${c.icon}`} style={{ fontSize: 16 }} />
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <input className="form-input" placeholder={parcelas > 1 ? 'Valor de cada parcela*' : 'Valor*'} value={valorMask} onChange={(e) => setValorMask(maskBRLInput(e.target.value))} />
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Emissão</label>
            <input type="date" className="form-input" value={emissao} onChange={(e) => setEmissao(e.target.value)} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Vencimento</label>
            <input type="date" className="form-input" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
          </div>
          <select className="form-input" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="pix">PIX</option>
            <option value="debito">Débito</option>
            <option value="ted">TED</option>
            <option value="boleto">Boleto</option>
            <option value="cartao">Cartão</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="outro">Outro</option>
          </select>
          <input className="form-input" placeholder="Código de barras" value={codigoBarras} onChange={(e) => setCodigoBarras(e.target.value)} />
          <input className="form-input" placeholder="Chave PIX" value={chavePix} onChange={(e) => setChavePix(e.target.value)} />
          <label className="form-label">Total de parcelas
            <input type="number" min={1} max={480} className="form-input" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value || 1))} />
          </label>
          {parcelas > 1 && (
            <label className="form-label">Parcela atual (a deste vencimento)
              <input type="number" min={1} max={parcelas} className="form-input" value={parcelaAtual} onChange={(e) => setParcelaAtual(Number(e.target.value || 1))} />
            </label>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--navy)', border: '1px solid var(--gray-100)', borderRadius: 8, padding: '8px 12px' }}>
            <input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} />
            Repete todo período (conta fixa)
          </label>
          {recorrente && (
            <select className="form-input" value={recorrenciaTipo} onChange={(e) => setRecorrenciaTipo(e.target.value)}>
              <option value="semanal">Semanal</option>
              <option value="mensal">Mensal</option>
              <option value="trimestral">Trimestral</option>
              <option value="anual">Anual</option>
            </select>
          )}
          <textarea className="form-input" placeholder="Observações" value={obs} onChange={(e) => setObs(e.target.value)} style={{ gridColumn: 'span 2', minHeight: 60, resize: 'vertical' }} />
        </div>
    </Modal>
  )
}
