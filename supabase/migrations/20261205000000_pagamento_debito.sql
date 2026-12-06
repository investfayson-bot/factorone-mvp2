-- Débito como forma de pagamento (ITA e demais clientes).
ALTER TABLE public.contas_pagar DROP CONSTRAINT IF EXISTS contas_pagar_tipo_pagamento_check;
ALTER TABLE public.contas_pagar ADD CONSTRAINT contas_pagar_tipo_pagamento_check
  CHECK (tipo_pagamento IS NULL OR tipo_pagamento IN ('pix','debito','ted','boleto','cartao','dinheiro','outro'));
