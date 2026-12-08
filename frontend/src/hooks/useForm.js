// Tiny form-state helper. Keeps values in one object and gives a change handler for inputs.
//   const f = useForm({ name: '', amount: 0 });
//   <input name="name" value={f.values.name} onChange={f.onChange} />
import { useState } from 'react';

export function useForm(initial) {
  const [values, setValues] = useState(initial);

  function onChange(e) {
    const { name, value, type, checked } = e.target;
    setValues((v) => ({ ...v, [name]: type === 'checkbox' ? checked : value }));
  }
  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));
  const reset = (next = initial) => setValues(next);

  return { values, setValues, onChange, set, reset };
}
