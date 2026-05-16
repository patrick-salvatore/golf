import type { Component, Accessor, Setter } from 'solid-js';

interface ChipsInputProps {
  chips: Accessor<number>;
  setChips: Setter<number>;
}

export const ChipsInput: Component<ChipsInputProps> = (props) => {
  return (
    <div class="card flex flex-col items-center justify-center py-6">
      <label class="text-slate-400 text-xs font-bold uppercase tracking-wider mb-4">
        Chips
      </label>
      <div class="flex items-center space-x-4">
        <button
          onClick={() => props.setChips((p) => Math.max(0, p - 1))}
          class="w-10 h-10 rounded-xl bg-slate-800 text-white hover:bg-slate-700 flex items-center justify-center font-bold text-xl active:bg-slate-600 transition-colors"
        >
          -
        </button>
        <span class="text-3xl font-bold text-white w-8 text-center">
          {props.chips()}
        </span>
        <button
          onClick={() => props.setChips((p) => p + 1)}
          class="w-10 h-10 rounded-xl bg-slate-800 text-white hover:bg-slate-700 flex items-center justify-center font-bold text-xl active:bg-slate-600 transition-colors"
        >
          +
        </button>
      </div>
    </div>
  );
};
