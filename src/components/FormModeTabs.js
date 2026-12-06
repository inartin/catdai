export default function FormModeTabs({ modes, value, onChange, label, className = "" }) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid grid-cols-2 gap-1 rounded-2xl border border-gray-200 bg-white p-1 shadow-sm ${className}`}
    >
      {modes.map(({ key, label }) => {
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(key)}
            className={`min-h-11 rounded-xl px-3 py-2 text-sm font-semibold transition-all duration-150 ${active
              ? "bg-primary text-white shadow-sm"
              : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
