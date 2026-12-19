-- View nutricional da TBCA para o seletor do diário.
create or replace view public.alimentos_tbca_macros as
with nutrientes_escolhidos as (
  select n.*,
    row_number() over (
      partition by n.alimento_codigo, n.componente, n.unidade
      order by n.ordem
    ) as repeticao
  from public.nutrientes_tbca n
)
select
  a.codigo,
  a.descricao as alimento,
  max(n.valor) filter (where n.componente = 'Energia' and n.unidade = 'kcal') as calorias_kcal,
  max(n.valor) filter (where n.componente = 'Proteína') as proteina_g,
  max(n.valor) filter (where n.componente = 'Carboidrato disponível') as carboidrato_disponivel_g,
  max(n.valor) filter (where n.componente = 'Carboidrato total') as carboidrato_total_g,
  max(n.valor) filter (where n.componente = 'Lipídios') as gordura_g,
  translate(lower(a.descricao), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') as busca
from public.alimentos_tbca a
left join nutrientes_escolhidos n
  on n.alimento_codigo = a.codigo and n.repeticao = 1
group by a.codigo, a.descricao;

grant select on public.alimentos_tbca_macros to service_role;
