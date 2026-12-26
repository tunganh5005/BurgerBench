import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useListNavigation,
  useRole,
  useTypeahead,
} from "@floating-ui/react";

const positioning = [
  offset(6),
  flip({ padding: 8 }),
  shift({ padding: 8 }),
  size({
    padding: 8,
    apply({ rects, availableWidth, availableHeight, elements }) {
      const width = Math.max(0, availableWidth);
      Object.assign(elements.floating.style, {
        minWidth: `${Math.min(width, Math.max(160, rects.reference.width))}px`,
        maxWidth: `${Math.min(width, Math.max(360, rects.reference.width))}px`,
        maxHeight: `${Math.max(0, Math.min(300, availableHeight))}px`,
      });
    },
  }),
];

export function ActionMenu({ label, actions, iconOnly = false }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const items = useRef([]);
  const { refs, context, floatingStyles } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "bottom-end",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: positioning,
  });
  const click = useClick(context);
  const dismiss = useDismiss(context, { ancestorScroll: true });
  const role = useRole(context, { role: "menu" });
  const navigation = useListNavigation(context, {
    listRef: items,
    activeIndex,
    onNavigate: setActiveIndex,
    focusItemOnOpen: true,
    loop: true,
  });
  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions(
    [click, dismiss, role, navigation],
  );

  return (
    <>
      <button
        type="button"
        ref={refs.setReference}
        className={iconOnly ? "action-trigger" : "button ghost menu-trigger"}
        aria-label={label}
        {...getReferenceProps()}
      >
        {iconOnly ? (
          <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <circle cx="4" cy="10" r="1.7" />
            <circle cx="10" cy="10" r="1.7" />
            <circle cx="16" cy="10" r="1.7" />
          </svg>
        ) : (
          <>
            {label}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path
                d="m4 6 4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </>
        )}
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager
            context={context}
            modal={false}
            initialFocus={-1}
          >
            <div
              ref={refs.setFloating}
              className="dropdown-list action-menu"
              style={floatingStyles}
              {...getFloatingProps()}
            >
              {actions.map((action, index) => (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  ref={(node) => {
                    items.current[index] = node;
                  }}
                  tabIndex={index === activeIndex ? 0 : -1}
                  className={action.danger ? "danger" : undefined}
                  title={action.title}
                  {...getItemProps({
                    onClick: () => {
                      setOpen(false);
                      action.run();
                    },
                  })}
                >
                  {action.label}
                </button>
              ))}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}

// Keep keyboard focus on the trigger while navigating the list, including
// when the options are rendered outside an overflowing card or table.
export default function Dropdown({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const items = useRef([]);
  const selected = options.findIndex((option) => option.value === value);
  const selectedIndex = selected === -1 ? null : selected;
  const text = options[selected]?.label ?? placeholder ?? options[0]?.label;
  const { refs, elements, context, floatingStyles, isPositioned } = useFloating(
    {
      open,
      onOpenChange: setOpen,
      placement: "bottom-start",
      strategy: "fixed",
      whileElementsMounted: autoUpdate,
      middleware: positioning,
    },
  );

  const role = useRole(context, { role: "select" });
  const dismiss = useDismiss(context, {
    escapeKey: false,
    ancestorScroll: true,
  });
  const navigation = useListNavigation(context, {
    listRef: items,
    activeIndex,
    selectedIndex,
    onNavigate: setActiveIndex,
    virtual: true,
    focusItemOnOpen: true,
    loop: true,
  });
  const typeahead = useTypeahead(context, {
    enabled: open,
    listRef: { current: options.map((option) => option.label) },
    activeIndex,
    selectedIndex,
    onMatch: setActiveIndex,
  });
  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions(
    [role, dismiss, navigation, typeahead],
  );

  function choose(index) {
    setOpen(false);
    refs.domReference.current?.focus({ preventScroll: true });
    if (options[index] && index !== selected) onChange(options[index].value);
  }

  function handleKey(event) {
    if (!open) return;
    if (event.key === "Escape") {
      // Escape closes the list first, leaving a native editor dialog open.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(activeIndex);
    }
  }

  // Native modal dialogs sit in the browser's top layer, above body portals.
  const container = elements.domReference?.closest('dialog, [role="dialog"]');
  return (
    <>
      <button
        ref={refs.setReference}
        type="button"
        className="dropdown"
        aria-label={label}
        disabled={disabled || !options.length}
        {...getReferenceProps({
          onClick: () => setOpen(!open),
          onKeyDown: handleKey,
        })}
      >
        <span>{text}</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open &&
        createPortal(
          <ul
            ref={refs.setFloating}
            className="dropdown-list"
            aria-label={label}
            style={{
              ...floatingStyles,
              visibility: isPositioned ? "visible" : "hidden",
            }}
            {...getFloatingProps()}
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                ref={(node) => {
                  items.current[index] = node;
                }}
                data-active={index === activeIndex}
                {...getItemProps({
                  active: index === activeIndex,
                  selected: index === selected,
                  onMouseDown: (event) => event.preventDefault(),
                  onClick: () => choose(index),
                })}
              >
                <span>{option.label}</span>
                {index === selected && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                  >
                    <path d="m2.5 8 3.5 3.5 7.5-7.5" />
                  </svg>
                )}
              </li>
            ))}
          </ul>,
          container ?? document.body,
        )}
    </>
  );
}
