import { useMemo, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search } from 'lucide-react';

export interface PaletteCommand {
  id: string;
  label: string;
  group: string;
  icon?: ReactNode;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
}

/** Ctrl/⌘+K launcher: the way to reach everything that isn't the chat. */
export default function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onMouseDown={onClose}
        >
          {/* Mounted fresh on every open, so the search and selection start empty. */}
          <PaletteBody onClose={onClose} commands={commands} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function PaletteBody({ onClose, commands }: Omit<CommandPaletteProps, 'open'>) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  function run(command: PaletteCommand | undefined) {
    if (!command) return;
    onClose();
    command.run();
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(filtered[active]);
    } else if (e.key === 'Escape') {
      // Close only the palette, not a view open underneath (it listens for Escape on window).
      e.stopPropagation();
      onClose();
    }
  }

  return (
    <motion.div
      role="dialog"
      aria-label="Command palette"
      className="w-full max-w-lg overflow-hidden rounded-2xl border border-cosmic-border bg-cosmic-surface shadow-2xl"
      initial={{ opacity: 0, y: -8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.98 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-3 border-b border-cosmic-border px-4">
        <Search size={16} className="flex-shrink-0 text-orbital-text-faint" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Open a view, find a chat, or run a command…"
          aria-label="Search commands"
          className="flex-1 bg-transparent py-3.5 text-sm text-orbital-text placeholder:text-orbital-text-faint focus:outline-none"
        />
        <kbd className="hidden rounded border border-cosmic-border px-1.5 py-0.5 font-mono text-[10px] text-orbital-text-faint sm:block">Esc</kbd>
      </div>
      <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
        {filtered.length === 0 && <li className="px-3 py-6 text-center text-sm text-orbital-text-faint">Nothing matches “{query}”.</li>}
        {filtered.map((command, i) => (
          <li key={command.id} role="option" aria-selected={i === active}>
            {(i === 0 || filtered[i - 1].group !== command.group) && (
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-orbital-text-faint">{command.group}</p>
            )}
            <button
              onMouseEnter={() => setActive(i)}
              onClick={() => run(command)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                i === active ? 'bg-cosmic-surface-2 text-orbital-text' : 'text-orbital-text-muted'
              }`}
            >
              <span className="flex-shrink-0 text-orbital-text-faint">{command.icon}</span>
              <span className="flex-1 truncate">{command.label}</span>
              {command.hint && <span className="text-xs text-orbital-text-faint">{command.hint}</span>}
            </button>
          </li>
        ))}
      </ul>
    </motion.div>
  );
}
