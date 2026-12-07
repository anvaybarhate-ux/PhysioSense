/*
From Uiverse.io by Creatlydev - https://uiverse.io/Creatlydev/silly-cat-86
MIT License, Copyright (c) Creatlydev (Samir Yangua Ruiz)
Adapted to JSX and PhysioSense theme (scoped under .phy-explore-btn).
*/
import React from 'react';

const CSS = `
.phy-explore-btn {
  line-height: 1;
  text-decoration: none;
  display: inline-flex;
  border: none;
  cursor: pointer;
  align-items: center;
  gap: 0.75rem;
  background-color: var(--phy-btn-clr, #2e7d5b);
  color: #ffffff;
  border-radius: 10rem;
  font-weight: 600;
  font-size: 14.5px;
  padding: 0.7rem 1.4rem 0.7rem 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.3s, transform 0.25s ease;
  box-shadow: 0 10px 24px -10px rgba(46, 125, 91, 0.55);
}

.phy-explore-btn__icon-wrapper {
  flex-shrink: 0;
  width: 25px;
  height: 25px;
  position: relative;
  color: var(--phy-btn-clr, #2e7d5b);
  background-color: #ffffff;
  border-radius: 50%;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.phy-explore-btn:hover:not(:disabled) {
  background-color: #183024;
  color: #ffffff;
  transform: translateY(-1px);
}

.phy-explore-btn:hover:not(:disabled) .phy-explore-btn__icon-wrapper {
  color: #183024;
}

.phy-explore-btn__icon-svg--copy {
  position: absolute;
  transform: translate(-150%, 150%);
}

.phy-explore-btn:hover:not(:disabled) .phy-explore-btn__icon-svg:first-child {
  transition: transform 0.3s ease-in-out;
  transform: translate(150%, -150%);
}

.phy-explore-btn:hover:not(:disabled) .phy-explore-btn__icon-svg--copy {
  transition: transform 0.3s ease-in-out 0.1s;
  transform: translate(0);
}
`;

export default function ExploreButton({
  children,
  onClick,
  type = 'button',
  color = '#2e7d5b',
  className = '',
  disabled = false
}) {
  return (
    <>
      <style>{CSS}</style>
      <button
        type={type}
        onClick={onClick}
        disabled={disabled}
        className={`phy-explore-btn ${className}`.trim()}
        style={{ '--phy-btn-clr': color }}
      >
        <span className="phy-explore-btn__icon-wrapper" aria-hidden="true">
          <svg
            viewBox="0 0 14 15"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="phy-explore-btn__icon-svg"
            width="10"
          >
            <path
              d="M13.376 11.552l-.264-10.44-10.44-.24.024 2.28 6.96-.048L.2 12.56l1.488 1.488 9.432-9.432-.048 6.912 2.304.024z"
              fill="currentColor"
            />
          </svg>
          <svg
            viewBox="0 0 14 15"
            fill="none"
            width="10"
            xmlns="http://www.w3.org/2000/svg"
            className="phy-explore-btn__icon-svg phy-explore-btn__icon-svg--copy"
          >
            <path
              d="M13.376 11.552l-.264-10.44-10.44-.24.024 2.28 6.96-.048L.2 12.56l1.488 1.488 9.432-9.432-.048 6.912 2.304.024z"
              fill="currentColor"
            />
          </svg>
        </span>
        {children}
      </button>
    </>
  );
}
