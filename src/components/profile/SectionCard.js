import React from 'react';

const SectionCard = React.memo(({ title, children, onEdit, isEditing }) => (
  <section className="profile-section-card">
    <div className="profile-section-heading">
      <h2>{title}</h2>
      {onEdit && (
        <button type="button" onClick={onEdit} className="profile-section-edit">
          {isEditing ? 'Cancel' : 'Edit'}
        </button>
      )}
    </div>
    <div className="profile-section-content">{children}</div>
  </section>
));

export default SectionCard;
