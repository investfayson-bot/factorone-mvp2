-- Gasto por caminhão: a conta a pagar pode apontar para o veículo (tabela ativos).
ALTER TABLE public.contas_pagar
  ADD COLUMN IF NOT EXISTS veiculo_id uuid REFERENCES public.ativos(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_contas_pagar_veiculo ON public.contas_pagar(veiculo_id) WHERE veiculo_id IS NOT NULL;
