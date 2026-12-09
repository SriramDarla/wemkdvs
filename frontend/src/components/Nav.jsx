import React from 'react'

export default function Nav({ onGo }) {
  return (
    <nav aria-label="Main">
      <div className="logo"><i />PIPEWATCH</div>
      <div className="links">
        <a href="#app">Check</a><a href="#process">Process</a><a href="#evidence">Evidence</a><a href="#limits">Limits</a>
        <a className="btn small" href="#app" onClick={() => onGo('check')}>Check a street</a>
      </div>
    </nav>
  )
}
