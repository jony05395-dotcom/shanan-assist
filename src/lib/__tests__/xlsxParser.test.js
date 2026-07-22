import { describe, expect, it } from 'vitest';
import { autoDetect, buildParsedRows } from '@/lib/xlsxParser';

describe('xlsx parser item-number detection', () => {
  it('uses the numeric item column when its header is a spreadsheet error', () => {
    const matrix = [
      ['קטגוריה', '#NAME?', 'פריט', 'תגובה'],
      [1, 1, 'היא לא אהבה דבר יותר מאשר', 'שוקולד וגבינה'],
      [1, 12, 'שאיפתה החזקה ביותר הייתה', 'לעוף לשמים'],
      [2, 2, 'שום דבר לא מאכזב יותר מ', 'לאהוב ללא הדדיות'],
      [2, 7, 'היא הייתה מבולבלת מ', 'אנשים שפגשה'],
    ];

    const detected = autoDetect([{ sheetName: 'גיליון1', matrix }]);
    expect(detected.itemCol).toBe('#NAME?');
    expect(detected.responseCol).toBe('תגובה');

    const rows = buildParsedRows(
      matrix,
      detected.headerRowIdx,
      detected.itemCol,
      detected.responseCol,
      detected.obsCol,
      detected.timeCol,
    );
    expect(rows.map(row => row.raw_item_number)).toEqual(['1', '12', '2', '7']);
  });
});
