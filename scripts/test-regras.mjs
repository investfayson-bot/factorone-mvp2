// Testes das regras financeiras: node --test scripts/test-regras.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { somarMeses, separarImpostos, ehReceitaOperacional, transacoesForaDasContas, valorEmAberto, gerarParcelas, proximaRecorrencia, tipoGasto, grupoGasto, saldoEmCaixa, preverCaixa, resumirGastos, resumirViagens, gastosPorVeiculo } from '../lib/financeiro/regras.ts'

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

test('parcela 2 de 60 gera as que faltam', () => {
  const p = gerarParcelas('2026-12-10', 2, 60)
  assert.equal(p.length, 59)
  assert.deepEqual(p[1], { parcela_atual: 3, data_vencimento: '2027-01-10' })
  assert.throws(() => gerarParcelas('2026-12-10', 61, 60))
})

test('conta fixa repete sem escorregar o dia e sem recriar o passado', () => {
  assert.equal(proximaRecorrencia('2027-01-30', 'mensal', '2027-02-28', '2027-02-01'), '2027-03-30')
  assert.equal(proximaRecorrencia('2026-03-05', 'mensal', '2026-03-05', '2026-12-01'), '2026-12-05')
  assert.equal(proximaRecorrencia('2026-12-01', 'semanal', '2026-12-01', '2026-12-01'), '2026-12-08')
})

test('tipo e grupo do gasto', () => {
  assert.equal(tipoGasto({ parcelas: 60, recorrente: true }), 'parcelado')
  assert.equal(tipoGasto({ parcelas: 1, recorrente: true }), 'fixo')
  assert.equal(grupoGasto('Diesel'), 'Caminhão')
  assert.equal(grupoGasto('Alimentação motorista'), 'Motorista')
  assert.equal(grupoGasto('FGTS'), 'Impostos e encargos')
  assert.equal(grupoGasto('Imposto municipal'), 'Impostos e encargos')
  assert.equal(grupoGasto('Seguro'), 'Outros')
})

test('caixa vai subtraindo a partir do saldo inicial', () => {
  const r = saldoEmCaixa([
    { tipo: 'saida', valor: 999, data: '2026-11-01' },
    { tipo: 'entrada', valor: 30000, categoria: 'Saldo inicial', data: '2026-12-01' },
    { tipo: 'saida', valor: 5000, categoria: 'Seguro', data: '2026-12-10' },
    { tipo: 'entrada', valor: 1000, categoria: 'Frete', data: '2026-12-11' },
    { tipo: 'saida', valor: 7, data: '2027-01-01' },
  ], '2026-12-15')
  assert.equal(r.saldo, 26000)
})

test('faltando dinheiro, mostra quanto e quando', () => {
  const r = preverCaixa(10000, [
    { data_vencimento: '2026-12-20', valor: 9000, status: 'pendente' },
    { data_vencimento: '2026-11-30', valor: 6000, valor_pago: 0, status: 'vencida' },
    { data_vencimento: '2026-12-05', valor: 500, status: 'paga' },
    { data_vencimento: '2027-01-05', valor: 500, status: 'pendente' },
  ], '2026-12-31')
  assert.equal(r.aPagar, 15000)
  assert.equal(r.saldoPrevisto, -5000)
  assert.equal(r.faltaEm, '2026-12-20')
})

test('relatório separa fixo, parcelado e variável', () => {
  const r = resumirGastos([
    { data_vencimento: '2026-12-01', valor: 100, recorrente: true, categoria: 'Contabilidade' },
    { data_vencimento: '2026-12-01', valor: 200, parcelas: 60, categoria: 'Prestação' },
    { data_vencimento: '2026-12-01', valor: 50, categoria: 'Ajuda de custo' },
    { data_vencimento: '2026-12-01', valor: 70, categoria: 'Diesel', status: 'cancelada' },
  ])
  assert.deepEqual(r.porTipo, { fixo: 100, parcelado: 200, variavel: 50 })
  assert.equal(r.porGrupo.Motorista['Ajuda de custo'], 50)
})

test('viagens: vazias, carregadas e frete por trecho', () => {
  const r = resumirViagens([
    { origem: 'Contagem', destino: 'Rio Branco', valor_frete: 3000 },
    { origem: 'Rio Branco', destino: 'Contagem', vazio: true },
    { origem: 'Contagem', destino: 'Rio Branco', valor_frete: 2500.5 },
    { origem: 'Contagem', destino: 'Rio Branco', valor_frete: 999, status: 'cancelada' },
  ])
  assert.equal(r.carregadas, 2)
  assert.equal(r.vazias, 1)
  assert.equal(r.percentualVazias, 33.3)
  assert.equal(r.totalCte, 5500.5)
  assert.deepEqual(r.porTrecho, [{ trecho: 'Contagem → Rio Branco', viagens: 2, frete: 5500.5 }])
  assert.equal(resumirViagens([]).percentualVazias, 0)
})

test('gasto por caminhão: soma por veículo e categoria, ignora sem veículo e canceladas', () => {
  const r = gastosPorVeiculo([
    { veiculo_id: 'a', valor: 1000, categoria: 'Diesel' },
    { veiculo_id: 'a', valor: 250.5, categoria: 'Diesel' },
    { veiculo_id: 'a', valor: 800, categoria: 'Manutenção' },
    { veiculo_id: 'b', valor: 300, categoria: 'Seguro' },
    { veiculo_id: 'b', valor: 999, categoria: 'Diesel', status: 'cancelada' },
    { valor: 5000, categoria: 'Aluguel' },
  ], [{ id: 'a', nome: 'Scania', placa: 'ABC1D23' }, { id: 'b', nome: 'Volvo' }])
  assert.equal(r.length, 2)
  assert.deepEqual(r[0], { veiculo_id: 'a', nome: 'Scania', placa: 'ABC1D23', total: 2050.5, porCategoria: { Diesel: 1250.5, 'Manutenção': 800 } })
  assert.equal(r[1].total, 300)
})
