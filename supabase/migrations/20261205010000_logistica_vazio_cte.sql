-- Viagem vazia ou carregada, com número do CT-e (valor do CT-e = valor_frete).
ALTER TABLE public.logistica_rotas
  ADD COLUMN IF NOT EXISTS vazio boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cte_numero text;

ALTER TABLE public.logistica_rotas DROP CONSTRAINT IF EXISTS logistica_rotas_vazio_sem_cte;
ALTER TABLE public.logistica_rotas ADD CONSTRAINT logistica_rotas_vazio_sem_cte
  CHECK (NOT vazio OR (cte_numero IS NULL AND valor_frete IS NULL));
