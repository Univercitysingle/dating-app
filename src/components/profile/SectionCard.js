import React from 'react';

const SectionCard = React.memo(({ title, children, onEdit, isEditing, className = '' }) => (
  <section className={'profile-section-card min-w-0 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900 sm:p-6 ' + className}>
    <div className="mb-4 flex items-center justify-between gap-4 border-b border-neutral-100 pb-3 dark:border-neutral-800">
      <h2 className="font-serif text-xl font-medium tracking-tight text-neutral-900 dark:text-neutral-100">{title}</h2>
      {onEdit && (
        <button type="button" onClick={onEdit} className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-neutral-800">
          {isEditing ? 'Cancel' : 'Edit'}
        </button>
      )}
    </div>
    <div className="min-w-0 text-sm leading-7 text-neutral-700 dark:text-neutral-300">{children}</div>
  </section>
));

export default SectionCard;
