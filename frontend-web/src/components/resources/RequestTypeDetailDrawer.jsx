import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Package,
  Tag,
  X,
  XCircle,
} from 'lucide-react'

export default function RequestTypeDetailDrawer({
  item,
  isOpen,
  onClose,
  onRequestNow,
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !item) return null

  const quantity = Number(item.quantity ?? 0)
  const isOutOfStock = Boolean(item.is_out_of_stock || quantity <= 0)
  const isLowStock = !isOutOfStock && quantity <= 20
  const isNew = Boolean(item.is_new)

  const handleCopySku = () => {
    if (item.sku) {
      navigator.clipboard?.writeText(item.sku)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return createPortal(
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <section
        className="modal-panel req-type-detail-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Details for ${item.name || item.label}`}
      >
        {/* Header */}
        <div className="modal-head">
          <div className="rr-drawer-title-group">
            <span className="rr-drawer-kicker">Resource Request Type Details</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 className="rr-drawer-title" style={{ margin: 0 }}>{item.name || item.label}</h2>
              {isNew && (
                <span className="human-new-badge" style={{ fontSize: '10px', padding: '2px 6px' }}>
                  New
                </span>
              )}
            </div>
          </div>
          <button
            className="modal-close"
            type="button"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body">
          {/* Stock Status Banner */}
          <div
            className={`rtd-stock-hero ${
              isOutOfStock
                ? 'hero-out-of-stock'
                : isLowStock
                  ? 'hero-low-stock'
                  : 'hero-in-stock'
            }`}
          >
            <div className="hero-icon-box">
              {isOutOfStock ? (
                <XCircle size={26} />
              ) : isLowStock ? (
                <AlertTriangle size={26} />
              ) : (
                <CheckCircle2 size={26} />
              )}
            </div>
            <div className="hero-info">
              <span className="hero-kicker">Inventory Status</span>
              <div className="hero-status-title">
                {isOutOfStock
                  ? 'Out of Stock'
                  : isLowStock
                    ? 'Low Stock · Replenishment Recommended'
                    : 'In Stock & Ready for Dispatch'}
              </div>
              <div className="hero-quantity">
                <strong>{isOutOfStock ? 0 : quantity.toLocaleString()}</strong> {item.unit || 'units'} available
              </div>
            </div>
          </div>

          {/* Specification Cards Grid */}
          <div className="rtd-specs-grid" style={{ marginBottom: 0 }}>
            <div className="rtd-spec-card">
              <span className="spec-label">Resource Category</span>
              <div className="spec-value">
                <Package size={15} />
                <span>{item.category_label || item.category || 'General'}</span>
              </div>
            </div>

            <div className="rtd-spec-card">
              <span className="spec-label">SKU Identifier</span>
              <div className="spec-value sku-box">
                <Tag size={14} />
                <code>{item.sku || 'N/A'}</code>
                {item.sku && (
                  <button
                    type="button"
                    className="btn-copy-sku"
                    onClick={handleCopySku}
                    title="Copy SKU to clipboard"
                  >
                    {copied ? <Check size={12} className="text-success" /> : <Copy size={12} />}
                  </button>
                )}
              </div>
            </div>

            <div className="rtd-spec-card">
              <span className="spec-label">Classification</span>
              <div className="spec-value">
                <Boxes size={15} />
                <span>{item.type || 'Consumable'}</span>
              </div>
            </div>

            <div className="rtd-spec-card">
              <span className="spec-label">Warehouse Storage</span>
              <div className="spec-value">
                <MapPin size={15} />
                <span>{item.storage_location || 'Warehouse Depot'}</span>
              </div>
            </div>

            {item.expiration_date && (
              <div className="rtd-spec-card">
                <span className="spec-label">Expiration Date</span>
                <div className="spec-value">
                  <Calendar size={15} />
                  <span>{item.expiration_date}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
          >
            Close
          </button>

          <button
            type="button"
            className={`button review ${isOutOfStock ? 'disabled' : ''}`}
            disabled={isOutOfStock}
            onClick={() => {
              if (!isOutOfStock) {
                onClose()
                onRequestNow?.(item)
              }
            }}
          >
            <span>{isOutOfStock ? 'Item Out of Stock' : 'Request This Resource'}</span>
            {!isOutOfStock && <ArrowRight size={14} />}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
