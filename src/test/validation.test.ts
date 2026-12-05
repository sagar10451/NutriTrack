import { describe, it, expect } from 'vitest';
import {
  validateFoodName,
  validateNutrientValue,
  validateQuantity,
  validateWaterAmount,
  validateAge,
  validateHeight,
  validateWeight,
  parseOptionalNumber,
} from '../utils/validation';

describe('validateFoodName', () => {
  it('rejects empty string', () => {
    expect(validateFoodName('')).toBe('Name is required');
    expect(validateFoodName('   ')).toBe('Name is required');
  });

  it('accepts valid name', () => {
    expect(validateFoodName('Roti')).toBeNull();
  });

  it('rejects name over 100 chars', () => {
    expect(validateFoodName('a'.repeat(101))).toBe('Name must be 100 characters or less');
  });
});

describe('validateNutrientValue', () => {
  it('accepts empty (optional)', () => {
    expect(validateNutrientValue('')).toBeNull();
  });

  it('accepts valid number', () => {
    expect(validateNutrientValue('42')).toBeNull();
    expect(validateNutrientValue('0')).toBeNull();
    expect(validateNutrientValue('3.14')).toBeNull();
  });

  it('rejects negative', () => {
    expect(validateNutrientValue('-1')).toBe('Cannot be negative');
  });

  it('rejects non-number', () => {
    expect(validateNutrientValue('abc')).toBe('Must be a number');
  });
});

describe('validateQuantity', () => {
  it('rejects zero', () => {
    expect(validateQuantity(0)).toBe('Must be greater than zero');
  });

  it('rejects negative', () => {
    expect(validateQuantity(-1)).toBe('Must be greater than zero');
  });

  it('accepts 0.5', () => {
    expect(validateQuantity(0.5)).toBeNull();
  });
});

describe('validateWaterAmount', () => {
  it('rejects zero', () => {
    expect(validateWaterAmount(0)).toBe('Must be greater than zero');
  });

  it('accepts 250', () => {
    expect(validateWaterAmount(250)).toBeNull();
  });
});

describe('validateAge', () => {
  it('accepts empty (optional)', () => {
    expect(validateAge('')).toBeNull();
  });

  it('rejects non-integer', () => {
    expect(validateAge(25.5)).toBe('Age must be a whole number');
  });

  it('accepts valid age', () => {
    expect(validateAge(25)).toBeNull();
  });
});

describe('validateHeight', () => {
  it('accepts valid height', () => {
    expect(validateHeight(170)).toBeNull();
  });

  it('rejects out of range', () => {
    expect(validateHeight(10)).toBe('Enter a valid height in cm');
  });
});

describe('validateWeight', () => {
  it('accepts valid weight', () => {
    expect(validateWeight(70)).toBeNull();
  });

  it('rejects out of range', () => {
    expect(validateWeight(800)).toBe('Enter a valid weight in kg');
  });
});

describe('parseOptionalNumber', () => {
  it('returns null for empty string', () => {
    expect(parseOptionalNumber('')).toBeNull();
    expect(parseOptionalNumber('  ')).toBeNull();
  });

  it('returns number for valid input', () => {
    expect(parseOptionalNumber('42')).toBe(42);
    expect(parseOptionalNumber('3.14')).toBeCloseTo(3.14);
  });

  it('returns null for non-number', () => {
    expect(parseOptionalNumber('abc')).toBeNull();
  });
});
