# Spec 008: Cobros — P2 (propuesta, pendiente de decisión)

## 1. ¿Stripe? — No, por ahora
Revisión del 2026-12-10:
- **Stripe no abre cuentas a empresas constituidas en Perú.** Perú no está en su lista pública de
  países soportados; en Latinoamérica solo aparecen México y Brasil.
- La única vía es crear una **LLC en EE. UU.** (p. ej. Stripe Atlas) y que Stripe la apruebe:
  costo de constitución, agente registrado anual, declaraciones tributarias en EE. UU. y cobros en
  USD. Solo conviene si la mayoría de clientes pagará con tarjeta desde el extranjero.
- **Nuestro cliente paga distinto:** en la sierra central casi no se usa tarjeta; se usa
  **Yape/Plin** y transferencia. Y en el modelo B2B2C (spec 006) quien paga es una cooperativa,
  municipalidad u ONG, que necesita **factura electrónica SUNAT** y paga por transferencia.

## 2. Alternativas peruanas
| Opción | A favor | Revisar antes de elegir |
|---|---|---|
| **Mercado Pago** | Cuenta de empresa peruana, API conocida, checkout con tarjeta | Comisión ≈ 3.29–3.49 % + S/ 1 (según plazo de abono); confirmar suscripciones (`preapproval`) en Perú |
| **Culqi** (Credicorp) | Peruano, acepta **Yape/Plin** y tarjetas | Comisión ≈ 3.44 % (fuentes discrepan); confirmar API de cargos recurrentes |
| **Izipay / Niubiz** | Bancos locales, POS | Tarifario no público; más orientado a comercio físico |
| **Transferencia + factura** | Cero comisión, es como pagan las instituciones | Proceso manual |

Las comisiones son referenciales (guías de terceros 2026); confirmar en el tarifario oficial.

## 3. Propuesta por fases
1. **Ahora (pilotos):** sin pasarela. Convenios con cooperativas/instituciones, factura electrónica
   (vía un OSE/PSE como Nubefact) y transferencia. El producto solo necesita un campo `plan` por
   cuenta u organización, activado a mano.
2. **Cuando haya demanda de autoservicio:** checkout mensual con **Culqi o Mercado Pago**
   (Yape + tarjeta), webhook firmado que activa el plan; nunca guardamos datos de tarjeta.
3. **Solo si se vende fuera de Perú:** evaluar LLC en EE. UU. + Stripe.

## 4. Decisiones pendientes del equipo
- Modelo: ¿gratis para el agricultor y pago institucional? ¿freemium por número de parcelas?
- Precio por organización / por hectárea / por productor acompañado.
