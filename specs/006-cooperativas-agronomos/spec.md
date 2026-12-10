# Spec 006: Cooperativas y agrónomos — P1 (propuesta)

## Por qué
La spec 001 define al **agrónomo/extensionista** como actor, pero el producto no le da un
lugar: hoy cada cuenta solo ve sus parcelas. El modelo de negocio más realista en el valle
del Mantaro es **B2B2C**: cooperativas, municipalidades, ONG y agroexportadoras que acompañan
a muchos productores (quien paga ≠ quien usa).

## Requerimientos
- **RF-O01 Organización:** una cuenta crea una organización e invita miembros por email
  (roles: `admin`, `agronomo`, `productor`).
- **RF-O02 Compartir parcelas:** el productor decide qué parcelas comparte con su organización;
  puede dejar de compartir en cualquier momento.
- **RF-O03 Vista del agrónomo:** mapa con todas las parcelas compartidas, filtradas por riesgo
  (sequía, helada, calor) de los próximos 7 días; nota de campo por parcela ("validado en campo").
- **RF-O04 Reporte:** PDF por parcela o por organización (diagnóstico, rotaciones, fuentes NASA
  con fecha) para reuniones de cooperativa y postulaciones a fondos (Agroideas, ProCiencia).

## Criterios
Un agrónomo ve solo parcelas compartidas con su organización; revocar el permiso las oculta al
instante.
