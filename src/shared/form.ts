export interface FormFieldLike extends HTMLElement {
  value: string;
}

/** Read a form control by name, including @material/web text fields. */
export function readFormField(
  form: HTMLFormElement,
  name: string,
): string {
  const field = form.querySelector<FormFieldLike>(`[name="${name}"]`);
  return typeof field?.value === 'string' ? field.value : '';
}
