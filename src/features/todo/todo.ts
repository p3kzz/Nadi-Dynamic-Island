import type { TodoItem } from "../../shared/types";

const STORAGE_KEY = "nadi.todos.v1";

export interface TodoController {
  focusInput: () => void;
  getPendingCount: () => number;
}

interface TodoOptions {
  onBack: () => void;
  onStateChange?: (pendingCount: number, totalCount: number) => void;
}

function isValidTodoItem(value: unknown): value is TodoItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.text === "string" &&
    typeof candidate.done === "boolean"
  );
}

function loadTodos(): TodoItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidTodoItem);
  } catch {
    return [];
  }
}

function saveTodos(items: TodoItem[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or access errors so UI stays responsive.
  }
}

function createTodoId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function initTodo(options: TodoOptions): TodoController {
  const backButton = document.querySelector<HTMLButtonElement>("#todo-back")!;
  const countEl = document.querySelector<HTMLElement>("#todo-count")!;
  const clearButton = document.querySelector<HTMLButtonElement>("#todo-clear")!;
  const formEl = document.querySelector<HTMLFormElement>("#todo-form")!;
  const inputEl = document.querySelector<HTMLInputElement>("#todo-input")!;
  const listEl = document.querySelector<HTMLUListElement>("#todo-list")!;
  const emptyEl = document.querySelector<HTMLElement>("#todo-empty")!;

  let items: TodoItem[] = loadTodos();

  function getPendingCount(): number {
    return items.filter((item) => !item.done).length;
  }

  function render(): void {
    const doneCount = items.filter((item) => item.done).length;
    const pendingCount = items.length - doneCount;

    countEl.textContent = `${doneCount}/${items.length}`;
    clearButton.hidden = doneCount === 0;
    emptyEl.hidden = items.length > 0;

    listEl.replaceChildren();

    for (const item of items) {
      const li = document.createElement("li");
      li.className = item.done ? "todo-item is-done" : "todo-item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "todo-checkbox";
      checkbox.checked = item.done;
      checkbox.setAttribute(
        "aria-label",
        item.done ? `Tandai "${item.text}" belum selesai` : `Tandai "${item.text}" selesai`,
      );
      checkbox.addEventListener("change", () => {
        item.done = checkbox.checked;
        saveTodos(items);
        render();
      });

      const textSpan = document.createElement("span");
      textSpan.className = "todo-text";
      textSpan.textContent = item.text;

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "todo-delete";
      deleteButton.setAttribute("aria-label", "Hapus tugas");
      deleteButton.textContent = "×";
      deleteButton.addEventListener("click", () => {
        items = items.filter((entry) => entry.id !== item.id);
        saveTodos(items);
        render();
      });

      li.append(checkbox, textSpan, deleteButton);
      listEl.append(li);
    }

    options.onStateChange?.(pendingCount, items.length);
  }

  function focusInput(): void {
    window.requestAnimationFrame(() => {
      inputEl.focus();
    });
  }

  backButton.addEventListener("click", () => {
    options.onBack();
  });

  clearButton.addEventListener("click", () => {
    items = items.filter((item) => !item.done);
    saveTodos(items);
    render();
  });

  formEl.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = inputEl.value.trim();
    if (!text) {
      return;
    }

    items.push({
      id: createTodoId(),
      text,
      done: false,
    });
    inputEl.value = "";
    saveTodos(items);
    render();
    inputEl.focus();
  });

  render();

  return {
    focusInput,
    getPendingCount,
  };
}
