import { Modal } from "./Modal";
import { Button } from "./ui";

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
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            size="lg"
            disabled={!current}
            onClick={() => {
              onPick(null);
              onClose();
            }}
          >
            Remove icon
          </Button>
          <div className="flex-1" />
          <Button variant="secondary" size="lg" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-8 gap-1.5">
        {ICONS.map((e) => (
          <button
            key={e}
            aria-label={`Use ${e}`}
            onClick={() => {
              onPick(e);
              onClose();
            }}
            className={`press flex aspect-square items-center justify-center rounded-ctl text-[20px] leading-none hover:scale-110 hover:bg-hover ${
              current === e ? "bg-acs shadow-[inset_0_0_0_1.5px_var(--pm-ac)]" : ""
            }`}
          >
            {e}
          </button>
        ))}
      </div>
    </Modal>
  );
}
