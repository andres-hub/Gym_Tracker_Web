/**
 * Reparto de errores de validación del backend entre los campos de un formulario.
 *
 * El backend (FluentValidation) devuelve `errors[]` con mensajes ya redactados.
 * Cada pantalla decide cómo reconocer el campo a partir del mensaje; este helper
 * es genérico y no conoce el contrato de ningún formulario concreto.
 */

/** Resultado del reparto: errores por campo y mensajes que no se pudieron asociar. */
export interface FormErrorDistribution<TField extends string> {
  /** Primer mensaje recibido para cada campo. */
  readonly fieldErrors: Partial<Record<TField, string>>;
  /** Mensajes que no corresponden a ningún campo del formulario. */
  readonly unmappedMessages: readonly string[];
}

/**
 * Asocia cada mensaje a un campo mediante `resolveField`.
 *
 * - Conserva el primer mensaje por campo (el backend puede repetir el campo).
 * - Agrupa en `unmappedMessages` los mensajes sin campo reconocible para que la
 *   pantalla los muestre como error global.
 */
export function distributeValidationErrors<TField extends string>(
  messages: readonly string[],
  resolveField: (message: string) => TField | null,
): FormErrorDistribution<TField> {
  const fieldErrors: Partial<Record<TField, string>> = {};
  const unmappedMessages: string[] = [];

  for (const message of messages) {
    const field = resolveField(message);
    if (field === null) {
      unmappedMessages.push(message);
    } else if (fieldErrors[field] === undefined) {
      fieldErrors[field] = message;
    }
  }

  return { fieldErrors, unmappedMessages };
}
