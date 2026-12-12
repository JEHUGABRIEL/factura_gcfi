import { useState } from 'react'
import type { AutocompleteOption } from './Autocomplete'

type Props = {
  options: AutocompleteOption[]
  /** Désignation de la ligne : texte libre ou nom du produit choisi. */
  value: string
  /** Saisie libre : le texte devient la désignation, sans produit associé. */
  onChange: (text: string) => void
  /** Sélection d'un produit dans la liste. */
  onSelect: (id: string) => void
  placeholder?: string
}

/**
 * Champ « Désignation » unique du formulaire de facture (ticket 85) : il
 * remplace les colonnes Produit et Description du formulaire, tout en gardant
 * l'autocomplétion sur le catalogue. Un texte libre reste accepté : il est
 * alors imprimé tel quel sur le PDF.
 */
export default function DesignationAutocomplete({
  options,
  value,
  onChange,
  onSelect,
  placeholder,
}: Props) {
  const [isOpen, setIsOpen] = useState(false)

  const term = value.trim().toLowerCase()
  const filtered = (
    term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options
  ).slice(0, 8)

  return (
    <div className="relative">
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value)
          setIsOpen(true)
        }}
        // Pas de sélection automatique du texte : la désignation est souvent
        // longue et doit pouvoir être corrigée au clavier sans être remplacée.
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        className="w-full rounded border border-gray-300 bg-brand-white px-2 py-1 text-sm text-brand-black outline-none focus:border-brand-red"
      />

      {isOpen && filtered.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded border border-gray-200 bg-brand-white shadow-lg">
          {filtered.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(option.id)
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

      {isOpen && term !== '' && filtered.length === 0 && (
        <div className="absolute z-10 mt-1 w-full rounded border border-gray-200 bg-brand-white px-3 py-2 text-sm text-gray-500 shadow-lg">
          Aucun produit — le texte sera imprimé tel quel.
        </div>
      )}
    </div>
  )
}
