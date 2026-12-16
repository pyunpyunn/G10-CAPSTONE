import { Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import { connectRealtimeNotifications } from '../../api/realtimeNotifications'
import { topicsForPath } from '../../utils/realtimeTopics'
import { hasAdminWebAccess } from '../../utils/personnelAccess'
import BrowserNotificationPrompt from '../notifications/BrowserNotificationPrompt'

const PINNED_STORAGE_KEY = 'resqperation_sidebar_pinned'

function getInitialPinnedState() {
  try {
    return localStorage.getItem(PINNED_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export default function AppShell({ user, pages, onLogout, onUserChange }) {
  const [isPinned, setIsPinned] = useState(getInitialPinnedState)
  const [isPeeking, setIsPeeking] = useState(false)
  const [isScrolled, setIsScrolled] = useState(false)
  const [isTopbarHovered, setIsTopbarHovered] = useState(false)
  const [isTopEdgeHovered, setIsTopEdgeHovered] = useState(false)
  const mainRef = useRef(null)
  const revealTimeoutRef = useRef(null)
  const userId = user?.user_id || user?.id
  const location = useLocation()
  const topicKey = topicsForPath(location.pathname, user?.role?.role_key === 'operations_admin').join(',')
  const adminAccess = hasAdminWebAccess(user)
  const notificationsAccess = user?.permissions?.web_modules?.includes('notifications') === true
  useEffect(() => connectRealtimeNotifications(userId, topicKey.split(','), { adminAccess, notificationsAccess }), [userId, topicKey, adminAccess, notificationsAccess])
  const shellClass = [
    'app-shell',
    location.pathname.startsWith('/rescuers') && location.pathname !== '/rescuers/teams' ? 'accounts-shell' : '',
    ['/situation', '/archive', '/rescuers', '/rescuers/teams'].includes(location.pathname) ? 'hide-page-scrollbar' : '',
    location.pathname.startsWith('/situation') ? 'situation-shell' : '',
    ['/mapping', '/weather'].includes(location.pathname) ? 'monitoring-shell' : '',
    location.pathname === '/mapping' ? 'mapping-shell' : '',
    location.pathname === '/households' || location.pathname.startsWith('/households/') ? 'household-shell' : '',
    isPinned ? 'left-pinned' : 'left-hidden',
    isPeeking && !isPinned ? 'left-peeking' : '',
    isScrolled && !isTopbarHovered && !isTopEdgeHovered ? 'topbar-hidden' : '',
  ].filter(Boolean).join(' ')

  useEffect(() => {
    const scrollContainer = mainRef.current

    if (!scrollContainer) return undefined

    function updateScrollState() {
      setIsScrolled(scrollContainer.scrollTop > 8)
    }

    scrollContainer.addEventListener('scroll', updateScrollState, { passive: true })

    return () => scrollContainer.removeEventListener('scroll', updateScrollState)
  }, [])

  useEffect(() => () => window.clearTimeout(revealTimeoutRef.current), [])

  function clearRevealTimeout() {
    window.clearTimeout(revealTimeoutRef.current)
  }

  function revealFromTopEdge() {
    clearRevealTimeout()
    setIsTopEdgeHovered(true)
  }

  function deferTopEdgeHide() {
    clearRevealTimeout()
    revealTimeoutRef.current = window.setTimeout(() => {
      setIsTopEdgeHovered(false)
    }, 320)
  }

  function revealFromTopbar() {
    clearRevealTimeout()
    setIsTopEdgeHovered(false)
    setIsTopbarHovered(true)
  }

  function hideFromTopbar(event) {
    const relatedTarget = event?.relatedTarget
    if (relatedTarget instanceof window.Node && event.currentTarget?.contains(relatedTarget)) return

    setIsTopbarHovered(false)
  }

  function handleTogglePin() {
    setIsPinned((prev) => {
      const next = !prev
      try {
        localStorage.setItem(PINNED_STORAGE_KEY, String(next))
      } catch {}
      return next
    })
  }

  return (
    <div className={shellClass}>
      <Sidebar
        notificationControl={notificationsAccess ? <BrowserNotificationPrompt key={userId} /> : null}
        pages={pages}
        isPinned={isPinned}
        onTogglePin={handleTogglePin}
        onPeekStart={() => setIsPeeking(true)}
        onPeekEnd={() => setIsPeeking(false)}
        onLogout={onLogout}
      />
      <div
        className="topbar-hover-zone"
        aria-hidden="true"
        onMouseEnter={revealFromTopEdge}
        onMouseLeave={deferTopEdgeHide}
      />
      <Topbar
        user={user}
        onMouseEnter={revealFromTopbar}
        onMouseLeave={hideFromTopbar}
        onFocusCapture={revealFromTopbar}
        onBlurCapture={hideFromTopbar}
      />
      <main className="main" ref={mainRef}>
        <div className="main-view">
          <Outlet context={{ user, onUserChange }} />
        </div>
      </main>
    </div>
  )
}
