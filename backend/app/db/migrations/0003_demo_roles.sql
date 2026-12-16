-- 0003 — papéis de demonstração distintos (RF25, PRD §8.5).
-- O token de sujeito (token_hash) e o token de cuidador (caregiver_token_hash) são
-- credenciais efêmeras separadas da mesma sessão; apenas o hash SHA-256 é gravado.
ALTER TABLE sessions ADD COLUMN caregiver_token_hash text UNIQUE;
