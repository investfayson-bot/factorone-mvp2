'use client'

import { useState } from 'react'
import { maskBRLInput, parseBRLInput, formatBRL } from '@/lib/currency-brl'
import { supabase } from '@/lib/supabase'
import Modal from '@/components/ui/Modal'

type Props = { conta: { id: string; nome: string; restante: number }; onClose: () => void; onPaid: () => void }

const mascara = (n: number) => maskBRLInput(String(Math.round(n * 100)))

export default function PagarContaModal({ conta, onClose, onPaid }: Props) {
  const [forma, setForma] = useState('pix')
  const [data, setData] = useState(new Date().toLocaleDateString('en-CA'))
  const [valorMask, setValorMask] = useState(mascara(conta.restante))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function confirmar() {
    setSalvando(true)
    setErro('')
    try {
      const { data: sess } = await supabase.auth.getSession()
      const token = sess.session?.access_token
      const res = await fetch(`/api/financeiro/pagar/${conta.id}/pagar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ data_pagamento: data, valor_pago: parseBRLInput(valorMask), tipo_pagamento: forma }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) return setErro(payload.error || 'Falha ao registrar o pagamento')
      onPaid()
      onClose()
    } catch {
      setErro('Sem conexão. Tente novamente.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Pagar ${conta.nome}`}
      footer={
        <>
          <button className="btn-action btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-action" disabled={salvando} onClick={() => void confirmar()}>{salvando ? 'Salvando…' : 'Confirmar pagamento'}</button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 14 }}>Em aberto: <b>{formatBRL(conta.restante)}</b></div>
        <label className="form-label">Forma
          <select className="form-input" value={forma} onChange={(e) => setForma(e.target.value)}>
            <option value="pix">PIX</option>
            <option value="debito">Débito</option>
            <option value="boleto">Boleto</option>
            <option value="ted">TED</option>
            <option value="cartao">Cartão</option>
            <option value="dinheiro">Dinheiro</option>
            <option value="outro">Outro</option>
          </select>
        </label>
        <label className="form-label">Data do pagamento
          <input type="date" className="form-input" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        <label className="form-label">Valor pago
          <input className="form-input" inputMode="numeric" value={valorMask} onChange={(e) => setValorMask(maskBRLInput(e.target.value))} />
        </label>
        {erro && <div role="alert" style={{ color: 'var(--neg)', fontSize: 13 }}>{erro}</div>}
      </div>
    </Modal>
  )
}
