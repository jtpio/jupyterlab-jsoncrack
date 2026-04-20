import { modify, applyEdits } from 'jsonc-parser';
import type { JSONPath } from 'jsonc-parser';
import { parseDocument } from 'yaml';

export type EditableFormat = 'json' | 'yaml';
export type EditableValue = string | number | boolean | null;

export interface IValueEdit {
  path: JSONPath;
  value: EditableValue;
}

const JSON_FORMATTING = {
  formattingOptions: { insertSpaces: true, tabSize: 2 }
};

/**
 * Apply a batch of edits to a JSON source, preserving formatting and comments
 * through jsonc-parser's text-level modify/applyEdits.
 */
function applyJsonEdits(source: string, edits: IValueEdit[]): string {
  let result = source;
  for (const { path, value } of edits) {
    const ops = modify(result, path, value, JSON_FORMATTING);
    result = applyEdits(result, ops);
  }
  return result;
}

/**
 * Apply a batch of edits to a YAML source, preserving comments and formatting
 * via the eemeli/yaml Document API.
 */
function applyYamlEdits(source: string, edits: IValueEdit[]): string {
  const doc = parseDocument(source);
  for (const { path, value } of edits) {
    doc.setIn(path, value);
  }
  return doc.toString();
}

/**
 * Apply multiple leaf-value edits to a document source in a single pass.
 *
 * For JSON the edits are applied sequentially as text operations.
 * For YAML all edits are applied to a single Document before re-serializing.
 */
export function applyValueEdits(
  source: string,
  format: EditableFormat,
  edits: IValueEdit[]
): string {
  if (edits.length === 0) {
    return source;
  }
  if (format === 'json') {
    return applyJsonEdits(source, edits);
  }
  return applyYamlEdits(source, edits);
}

/**
 * Convenience wrapper for a single edit.
 */
export function applyValueEdit(
  source: string,
  format: EditableFormat,
  path: JSONPath,
  value: EditableValue
): string {
  return applyValueEdits(source, format, [{ path, value }]);
}
