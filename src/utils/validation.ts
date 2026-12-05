// ─── Form validation helpers ─────────────────────────────────────────

export function validateFoodName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Name is required';
  if (trimmed.length > 100) return 'Name must be 100 characters or less';
  return null;
}

export function validateNutrientValue(value: string): string | null {
  if (value === '' || value === undefined) return null; // optional
  const num = Number(value);
  if (isNaN(num)) return 'Must be a number';
  if (num < 0) return 'Cannot be negative';
  if (num > 99999) return 'Value too large';
  return null;
}

export function validateQuantity(value: string | number): string | null {
  const num = typeof value === 'string' ? Number(value) : value;
  if (isNaN(num)) return 'Must be a number';
  if (num <= 0) return 'Must be greater than zero';
  if (num > 99999) return 'Value too large';
  return null;
}

export function validateWaterAmount(value: string | number): string | null {
  const num = typeof value === 'string' ? Number(value) : value;
  if (isNaN(num)) return 'Must be a number';
  if (num <= 0) return 'Must be greater than zero';
  if (num > 50000) return 'Value too large';
  return null;
}

export function validateAge(value: string | number): string | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = typeof value === 'string' ? Number(value) : value;
  if (isNaN(num)) return 'Must be a number';
  if (num < 1 || num > 150) return 'Enter a valid age';
  if (!Number.isInteger(num)) return 'Age must be a whole number';
  return null;
}

export function validateHeight(value: string | number): string | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = typeof value === 'string' ? Number(value) : value;
  if (isNaN(num)) return 'Must be a number';
  if (num < 30 || num > 300) return 'Enter a valid height in cm';
  return null;
}

export function validateWeight(value: string | number): string | null {
  if (value === '' || value === null || value === undefined) return null;
  const num = typeof value === 'string' ? Number(value) : value;
  if (isNaN(num)) return 'Must be a number';
  if (num < 1 || num > 700) return 'Enter a valid weight in kg';
  return null;
}

export function parseOptionalNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const num = Number(value);
  return isNaN(num) ? null : num;
}
