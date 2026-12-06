-- Colunas que o banco de produção do FactorOne não tem (conferido em 06/12/2026) e que
-- contas fixas, parcelas x/y, baixa com forma de pagamento e caixa do dia usam.
-- Só adiciona; não apaga nem altera dado existente. Pode rodar mais de uma vez.

-- contas_pagar
ALTER TABLE public.contas_pagar
  ADD COLUMN IF NOT EXISTS tipo_pagamento text,
  ADD COLUMN IF NOT EXISTS data_emissao date DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS codigo_barras text,
  ADD COLUMN IF NOT EXISTS chave_pix text,
  ADD COLUMN IF NOT EXISTS comprovante_url text,
  ADD COLUMN IF NOT EXISTS recorrente boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS recorrencia_tipo text,
  ADD COLUMN IF NOT EXISTS recorrencia_proxima date,
  ADD COLUMN IF NOT EXISTS parcela_atual int DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parcela_pai_id uuid REFERENCES public.contas_pagar(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE public.contas_pagar DROP CONSTRAINT IF EXISTS contas_pagar_tipo_pagamento_check;
ALTER TABLE public.contas_pagar ADD CONSTRAINT contas_pagar_tipo_pagamento_check
  CHECK (tipo_pagamento IS NULL OR tipo_pagamento IN ('pix','debito','ted','boleto','cartao','dinheiro','outro'));

ALTER TABLE public.contas_pagar DROP CONSTRAINT IF EXISTS contas_pagar_recorrencia_tipo_check;
ALTER TABLE public.contas_pagar ADD CONSTRAINT contas_pagar_recorrencia_tipo_check
  CHECK (recorrencia_tipo IS NULL OR recorrencia_tipo IN ('semanal','mensal','trimestral','anual'));

-- contas_receber
ALTER TABLE public.contas_receber
  ADD COLUMN IF NOT EXISTS data_emissao date DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS recorrente boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS recorrencia_tipo text,
  ADD COLUMN IF NOT EXISTS recorrencia_proxima date,
  ADD COLUMN IF NOT EXISTS parcelas int DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parcela_atual int DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parcela_pai_id uuid REFERENCES public.contas_receber(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- transacoes é uma view sobre a tabela transactions: a coluna entra na tabela e a view é recriada
-- com as colunas antigas na mesma ordem e as novas no fim.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS conta_pagar_id uuid REFERENCES public.contas_pagar(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conta_receber_id uuid REFERENCES public.contas_receber(id) ON DELETE SET NULL;

CREATE OR REPLACE VIEW public.transacoes AS
  SELECT id, empresa_id, data, descricao, categoria, tipo, valor, status, created_at,
         due_date, competencia, banco, projeto_id, conta_pagar_id, conta_receber_id
  FROM public.transactions;
