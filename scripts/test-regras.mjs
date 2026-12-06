// Testes das regras financeiras: node --test scripts/test-regras.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { somarMeses, separarImpostos, ehReceitaOperacional, transacoesForaDasContas, valorEmAberto } from '../lib/financeiro/regras.ts'

test('parcelas não pulam fevereiro e voltam ao dia original', () => {
  assert.deepEqual([0, 1, 2].map((i) => somarMeses('2027-01-30', i)), ['2027-01-30', '2027-02-28', '2027-03-30'])
  assert.equal(somarMeses('2028-01-31', 1), '2028-02-29')
  assert.equal(somarMeses('2026-12-15', 1), '2027-01-15')
})

test('imposto é descontado uma única vez', () => {
  const r = separarImpostos([
    { tipo: 'saida', categoria: 'impostos', valor: 1000 },
    { tipo: 'saida', categoria: 'IRPJ', valor: 200 },
    { tipo: 'saida', categoria: 'Imposto de Renda', valor: 50 },
    { tipo: 'saida', categoria: 'Aluguel', valor: 999 },
    { tipo: 'entrada', categoria: 'impostos', valor: 777 },
  ])
  assert.deepEqual(r, { deducoes: 1000, impostosSobreLucro: 250 })
})

test('aporte, empréstimo e receita financeira não são faturamento', () => {
  for (const c of ['Aporte', 'Empréstimo', 'emprestimo bancario', 'Recurso próprio', 'financeira']) {
    assert.equal(ehReceitaOperacional({ tipo: 'entrada', categoria: c }), false, c)
  }
  assert.equal(ehReceitaOperacional({ tipo: 'entrada', categoria: 'Vendas' }), true)
  assert.equal(ehReceitaOperacional({ tipo: 'entrada', categoria: null }), true)
  assert.equal(ehReceitaOperacional({ tipo: 'saida', categoria: 'Vendas' }), false)
})

test('média histórica ignora o que veio de contas agendadas', () => {
  const txs = [
    { id: 'a', tipo: 'saida', valor: 10 },
    { id: 'b', tipo: 'saida', valor: 20, conta_pagar_id: 'x' },
    { id: 'c', tipo: 'saida', valor: 30 },
    { id: 'd', tipo: 'entrada', valor: 40, conta_receber_id: 'y' },
    { id: 'e', tipo: 'saida', valor: 50, descricao: 'Pagamento: seguro' },
  ]
  assert.deepEqual(transacoesForaDasContas(txs, new Set(['c'])).map((t) => t.id), ['a'])
})

test('conta parcialmente paga projeta só o restante', () => {
  assert.equal(valorEmAberto(1000, 400), 600)
  assert.equal(valorEmAberto(1000, null), 1000)
  assert.equal(valorEmAberto(100, 130), 0)
})
