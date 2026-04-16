import type { NodeData, NodeRow } from 'jsoncrack-react';
import type { JSONPath } from 'jsonc-parser';
import * as React from 'react';

import type { IValueEdit, EditableValue } from './editing';
import type { JSONCrackDocumentFormat } from './formats';

const LEAF_TYPES = new Set(['string', 'number', 'boolean', 'null']);
const EDITABLE_FORMATS = new Set<JSONCrackDocumentFormat>(['json', 'yaml']);

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL_COLOR_RE = /^(rgb|rgba|hsl|hsla)\s*\(/i;

/**
 * Check whether a node represents a leaf (all rows are primitive values
 * with no outgoing edges). A "leaf" may still contain multiple key/value
 * rows, e.g. an inline object whose children are all primitives.
 */
export function isLeafNode(node: NodeData): boolean {
  return node.text.every(row => !row.to?.length && LEAF_TYPES.has(row.type));
}

/**
 * True if the value looks like a CSS color string (hex or rgb/hsl-family).
 */
function isColorString(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const v = value.trim();
  return HEX_COLOR_RE.test(v) || FUNCTIONAL_COLOR_RE.test(v);
}

/**
 * Format a JSON path as a human-readable breadcrumb string.
 */
function formatPath(path: JSONPath): string {
  if (path.length === 0) {
    return '(root)';
  }
  return path
    .map(segment => (typeof segment === 'number' ? `[${segment}]` : segment))
    .join(' \u203A ');
}

/**
 * Resolve the full document path for a specific row of a node.
 *
 * - If the row has an explicit key (object property), append it to the node path.
 * - If the node has exactly one keyless row, the node path already points to the value.
 * - Otherwise fall back to the row index (array element case).
 */
function computeRowPath(
  basePath: JSONPath,
  row: NodeRow,
  rowIndex: number,
  rowCount: number
): JSONPath {
  if (row.key !== null) {
    return [...basePath, row.key];
  }
  if (rowCount === 1) {
    return basePath;
  }
  return [...basePath, rowIndex];
}

/**
 * Render a value as the initial string shown in the editor.
 */
function rowInitialValue(row: NodeRow): string {
  return row.value === null ? '' : String(row.value);
}

/**
 * Coerce a string input to the appropriate JS type, based on the
 * declared node type. Returns the typed value or an error message.
 */
function coerceValue(
  input: string,
  type: string
): { value: EditableValue; error: null } | { value: null; error: string } {
  switch (type) {
    case 'string':
      return { value: input, error: null };
    case 'number': {
      const num = Number(input);
      if (input.trim() === '' || isNaN(num)) {
        return { value: null, error: 'Invalid number' };
      }
      return { value: num, error: null };
    }
    case 'boolean':
      return { value: input === 'true', error: null };
    case 'null':
      return { value: null, error: null };
    default:
      return { value: null, error: `Unsupported type: ${type}` };
  }
}

interface IInspectorPanelProps {
  selectedNode: NodeData;
  format: JSONCrackDocumentFormat;
  onValueChange: (edits: IValueEdit[]) => void;
  onDismiss: () => void;
}

/**
 * Read-only info shown for non-editable nodes (containers, unsupported formats).
 */
function ReadOnlyInfo(props: {
  node: NodeData;
  onDismiss: () => void;
}): JSX.Element {
  const { node, onDismiss } = props;
  const row = node.text[0];
  const childCount = row?.childrenCount;
  const typeName = row?.type ?? 'unknown';

  let description: string;
  if (typeName === 'object') {
    description = `Object with ${childCount ?? '?'} properties`;
  } else if (typeName === 'array') {
    description = `Array with ${childCount ?? '?'} elements`;
  } else {
    description = `Type: ${typeName}`;
  }

  return (
    <div className="jp-jupyterlab-jsoncrackInspector">
      <div className="jp-jupyterlab-jsoncrackInspectorHeader">
        <span className="jp-jupyterlab-jsoncrackInspectorTitle">Inspector</span>
        <button
          className="jp-jupyterlab-jsoncrackInspectorClose"
          onClick={onDismiss}
          title="Close inspector"
        >
          ✕
        </button>
      </div>
      {node.path ? (
        <div className="jp-jupyterlab-jsoncrackInspectorPath">
          {formatPath(node.path)}
        </div>
      ) : null}
      <div className="jp-jupyterlab-jsoncrackInspectorPlaceholder">
        {description}
      </div>
    </div>
  );
}

/**
 * One editable field inside the inspector — corresponds to a single NodeRow.
 */
function RowField(props: {
  row: NodeRow;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}): JSX.Element {
  const { row, value, error, onChange } = props;
  const type = row.type;
  const label = row.key ?? '(value)';
  const swatchColor = isColorString(row.value) ? (row.value as string) : null;

  const commonHandlers = {
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >
    ) => onChange(e.target.value)
  };

  let control: JSX.Element;
  if (type === 'boolean') {
    control = (
      <select
        className="jp-jupyterlab-jsoncrackInspectorSelect"
        value={value}
        {...commonHandlers}
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    );
  } else if (type === 'null') {
    control = (
      <input
        className="jp-jupyterlab-jsoncrackInspectorInput"
        value="null"
        disabled
      />
    );
  } else if (type === 'string') {
    control = (
      <textarea
        className="jp-jupyterlab-jsoncrackInspectorTextarea"
        value={value}
        {...commonHandlers}
        rows={2}
      />
    );
  } else {
    control = (
      <input
        className="jp-jupyterlab-jsoncrackInspectorInput"
        type="text"
        value={value}
        {...commonHandlers}
      />
    );
  }

  return (
    <div className="jp-jupyterlab-jsoncrackInspectorField">
      <div className="jp-jupyterlab-jsoncrackInspectorFieldHeader">
        <span className="jp-jupyterlab-jsoncrackInspectorKey">{label}</span>
        <span className="jp-jupyterlab-jsoncrackInspectorType">{type}</span>
      </div>
      <div className="jp-jupyterlab-jsoncrackInspectorControl">
        {swatchColor ? (
          <span
            className="jp-jupyterlab-jsoncrackInspectorSwatch"
            style={{ backgroundColor: swatchColor }}
            aria-hidden="true"
          />
        ) : null}
        <div className="jp-jupyterlab-jsoncrackInspectorControlInput">
          {control}
        </div>
      </div>
      {error ? (
        <div className="jp-jupyterlab-jsoncrackInspectorError">{error}</div>
      ) : null}
    </div>
  );
}

/**
 * Editable inspector for a leaf node. Handles multi-row leaves by
 * rendering one editor per row and applying all pending changes together.
 */
function LeafEditor(props: {
  node: NodeData;
  onValueChange: (edits: IValueEdit[]) => void;
  onDismiss: () => void;
}): JSX.Element {
  const { node, onValueChange, onDismiss } = props;
  const basePath = node.path ?? [];
  const rows = node.text;

  const initial = React.useMemo(() => rows.map(rowInitialValue), [rows]);

  const [values, setValues] = React.useState<string[]>(initial);
  const [errors, setErrors] = React.useState<(string | null)[]>(() =>
    rows.map(() => null)
  );

  // Reset when the selected node changes.
  React.useEffect(() => {
    setValues(rows.map(rowInitialValue));
    setErrors(rows.map(() => null));
  }, [node.id, rows]);

  const updateValue = (index: number, newValue: string): void => {
    setValues(prev => {
      const next = prev.slice();
      next[index] = newValue;
      return next;
    });
    setErrors(prev => {
      if (prev[index] === null) {
        return prev;
      }
      const next = prev.slice();
      next[index] = null;
      return next;
    });
  };

  const handleApply = (): void => {
    const edits: IValueEdit[] = [];
    const newErrors: (string | null)[] = rows.map(() => null);
    let hasError = false;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.type === 'null') {
        continue;
      }
      const original = rowInitialValue(row);
      const current = values[i];
      if (current === original) {
        continue;
      }
      const result = coerceValue(current, row.type);
      if (result.error) {
        newErrors[i] = result.error;
        hasError = true;
        continue;
      }
      const rowPath = computeRowPath(basePath, row, i, rows.length);
      edits.push({ path: rowPath, value: result.value });
    }

    setErrors(newErrors);
    if (hasError || edits.length === 0) {
      return;
    }
    onValueChange(edits);
  };

  const handleCancel = (): void => {
    setValues(initial);
    setErrors(rows.map(() => null));
  };

  const allNull = rows.every(r => r.type === 'null');

  return (
    <div className="jp-jupyterlab-jsoncrackInspector">
      <div className="jp-jupyterlab-jsoncrackInspectorHeader">
        <span className="jp-jupyterlab-jsoncrackInspectorTitle">Inspector</span>
        <button
          className="jp-jupyterlab-jsoncrackInspectorClose"
          onClick={onDismiss}
          title="Close inspector"
        >
          ✕
        </button>
      </div>

      <div className="jp-jupyterlab-jsoncrackInspectorPath">
        {formatPath(basePath)}
      </div>

      <div className="jp-jupyterlab-jsoncrackInspectorFields">
        {rows.map((row, i) => (
          <RowField
            key={`${row.key ?? 'null'}-${i}`}
            row={row}
            value={values[i] ?? ''}
            error={errors[i] ?? null}
            onChange={v => updateValue(i, v)}
          />
        ))}
      </div>

      {!allNull ? (
        <div className="jp-jupyterlab-jsoncrackInspectorActions">
          <button
            className="jp-jupyterlab-jsoncrackInspectorApply"
            onClick={handleApply}
          >
            Apply
          </button>
          <button
            className="jp-jupyterlab-jsoncrackInspectorCancel"
            onClick={handleCancel}
          >
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Inspector panel displayed alongside the graph.
 *
 * Shows editable fields for leaf nodes in JSON/YAML documents (including
 * multi-row leaves like inline objects), and read-only info for container
 * nodes or unsupported formats.
 */
export function InspectorPanel(props: IInspectorPanelProps): JSX.Element {
  const { selectedNode, format, onValueChange, onDismiss } = props;

  const canEdit = isLeafNode(selectedNode) && EDITABLE_FORMATS.has(format);

  if (canEdit) {
    return (
      <LeafEditor
        node={selectedNode}
        onValueChange={onValueChange}
        onDismiss={onDismiss}
      />
    );
  }

  return <ReadOnlyInfo node={selectedNode} onDismiss={onDismiss} />;
}
