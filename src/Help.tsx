import { MOD } from "./platform";

const groups: [string, [string, string][]][] = [
  ["Move", [
    ["↑ ↓  or  k j", "Move cursor"],
    ["Shift+↑ ↓  or  K J", "Extend selection"],
    ["Space", "Toggle selection"],
    [`${MOD}A`, "Select all"],
    ["Home End  or  g G", "First / last"],
    ["PgUp PgDn", "Jump 10 rows"],
    ["Esc", "Clear selection / clipboard"],
  ]],
  ["Navigate", [
    ["Enter  →  l", "Open folder or file"],
    ["Backspace  ←  h", "Parent folder"],
    ["Alt+← Alt+→", "Back / forward"],
    ["0  ~", "Home"],
    ["1 … 9", "Places"],
  ]],
  ["Edit", [
    ["n", "New file"],
    ["Shift+N", "New folder"],
    ["r  F2", "Rename"],
    [`${MOD}C  ${MOD}X`, "Copy / cut"],
    [`${MOD}V`, "Paste here"],
    [`Delete  ${MOD}Backspace`, "Delete"],
    [".", "Show hidden files"],
  ]],
];

export function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="help" onClick={(e) => e.stopPropagation()}>
        {groups.map(([title, keys]) => (
          <section key={title}>
            <div className="section">{title}</div>
            {keys.map(([k, d]) => (
              <div className="help-row" key={k}>
                <span>{d}</span>
                <kbd>{k}</kbd>
              </div>
            ))}
          </section>
        ))}
        <div className="faint help-foot">Press any key to close</div>
      </div>
    </div>
  );
}
