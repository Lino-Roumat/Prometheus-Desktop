import { Modal, btnGhost } from "./Modal";

const ICONS = [
  "💬","💡","📚","📝","✍️","🎓","🧠","🔬","💻","🛠️","🎨","🎵",
  "🎮","🚀","🌍","🏠","💼","💰","📈","🧾","🍳","🏋️","✈️","🧳",
  "❤️","⭐","🔥","🌱","🐪","🦊","🐱","🐶","🤖","👾","🧩","🔒",
  "📅","📌","🎯","🧪","📷","🎬","📖","⚡","🌙","☀️","🍀","🎁",
];

export function IconPicker({
  title,
  current,
  onPick,
  onClose,
}: {
  title: string;
  current: string | null;
  onPick: (icon: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="grid grid-cols-8 gap-1.5">
        {ICONS.map((e) => (
          <button
            key={e}
            onClick={() => {
              onPick(e);
              onClose();
            }}
            className={`flex h-10 items-center justify-center rounded-lg text-xl hover:bg-zinc-200 dark:hover:bg-zinc-800 ${
              current === e ? "bg-ember-500/20 ring-1 ring-ember-400" : ""
            }`}
          >
            {e}
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-between">
        <button
          className="text-sm text-zinc-500 hover:underline"
          onClick={() => {
            onPick(null);
            onClose();
          }}
        >
          Remove icon
        </button>
        <button className={btnGhost} onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
