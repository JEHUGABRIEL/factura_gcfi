import { useState } from 'react'

export type AutocompleteOption = {
  id: string
  label: string
  hint?: string
}

type Props = {
  options: AutocompleteOption[]
  /** Id de l'option sélectionnée, chaîne vide si aucune. */
  value: string
  onChange: (id: string) => void
  placeholder?: string
}

export default function Autocomplete({
  options,
  value,
  onChange,
  placeholder,
}: Props) {
  const selected = options.find((option) => option.id === value)
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)

  const term = query.trim().toLowerCase()
  const filtered = (
    term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options
  ).slice(0, 8)

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded border border-gray-300 bg-brand-white px-2 py-1 focus-within:border-brand-red">
        <input
          value={selected ? selected.label : query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value)
            if (selected) onChange('')
            setIsOpen(true)
          }}
          onFocus={(event) => {
            event.target.select()
            setIsOpen(true)
          }}
          onBlur={() => setIsOpen(false)}
          className="w-full bg-transparent text-sm text-brand-black outline-none"
        />
        {selected && (
          <button
            type="button"
            aria-label="Effacer la sélection"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange('')
              setQuery('')
            }}
            className="text-sm text-gray-500 hover:text-brand-red"
          >
            ×
          </button>
        )}
      </div>

      {isOpen && filtered.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded border border-gray-200 bg-brand-white shadow-lg">
          {filtered.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(option.id)
                  setQuery('')
                  setIsOpen(false)
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm text-brand-black hover:bg-brand-gray"
              >
                <span>{option.label}</span>
                {option.hint && (
                  <span className="shrink-0 text-xs text-gray-500">
                    {option.hint}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {isOpen && filtered.length === 0 && (
        <div className="absolute z-10 mt-1 w-full rounded border border-gray-200 bg-brand-white px-3 py-2 text-sm text-gray-500 shadow-lg">
          Aucun résultat
        </div>
      )}
    </div>
  )
}
