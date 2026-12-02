import { useCallback, useState } from 'react'
import { CheckCircle2, Plus } from 'lucide-react'
import { getResourceRequestTypes } from '../api/resourceRequestApi'
import { useModuleData } from '../utils/useModuleData'
import PageHeader from '../components/ui/PageHeader'
import DataFilterBar from '../components/ui/DataFilterBar'
import PaginationBar from '../components/ui/PaginationBar'
import LoadingState from '../components/ui/LoadingState'
import EmptyState from '../components/ui/EmptyState'
import RequestTypeCard from '../components/resources/RequestTypeCard'
import RequestTypeDetailDrawer from '../components/resources/RequestTypeDetailDrawer'
import DeclareRequestTypeModal from '../components/resources/DeclareRequestTypeModal'
import RequestResourceModal from '../components/resources/RequestResourceModal'

export default function RequestTypesPage() {
  // Pagination & Filter States
  const [page, setPage] = useState(1)
  const perPage = 10
  const [category, setCategory] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [search, setSearch] = useState('')

  // UI Interactive States
  const [selectedItem, setSelectedItem] = useState(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [isDeclareModalOpen, setIsDeclareModalOpen] = useState(false)
  const [requestModalItem, setRequestModalItem] = useState(null)
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false)
  const [successToast, setSuccessToast] = useState(null)

  // API Data Fetcher
  const loader = useCallback(
    () =>
      getResourceRequestTypes({
        page,
        per_page: perPage,
        category,
        status,
        sort,
        search,
      }),
    [page, perPage, category, status, sort, search],
  )

  const { data, error, loading, refresh } = useModuleData(loader)
  const isInitialLoading = loading && !data
  const hasBlockingError = Boolean(error && !data)

  // Extract pagination, items, summary & categories
  const cardsPagination = data?.cards || data?.inventory || {}
  const items = cardsPagination.data || []
  const summary = data?.summary || {
    total_types: items.length,
    in_stock_count: items.filter((i) => !i.is_out_of_stock && i.quantity > 0).length,
    out_of_stock_count: items.filter((i) => i.is_out_of_stock || i.quantity <= 0).length,
    total_available_units: items.reduce((sum, i) => sum + (i.is_out_of_stock ? 0 : Number(i.quantity || 0)), 0),
  }
  const categories = data?.categories || [
    { key: 'all', label: 'All Categories', count: summary.total_types },
  ]
  const isCatalogConnected = Boolean(data?.source && data.source !== 'database_empty')

  // Handlers
  const handleSelectItem = (item) => {
    setSelectedItem(item)
    setIsDetailOpen(true)
  }

  const handleRequestNow = (item) => {
    setRequestModalItem(item)
    setIsRequestModalOpen(true)
  }

  const handleRequestSuccess = (res, itm, qty) => {
    const reqId = res?.data?.request?.request_id || ''
    setSuccessToast(`Resource request ${reqId ? `#${reqId} ` : ''}for ${qty} ${itm.unit || 'units'} of "${itm.name || itm.label}" was successfully submitted!`)
    setTimeout(() => setSuccessToast(null), 6000)
    refresh()
  }

  const handleDeclareSuccess = () => {
    setSuccessToast('New request type successfully added and prioritized in catalog!')
    setTimeout(() => setSuccessToast(null), 5000)
    refresh()
  }

  const handleResetFilters = () => {
    setCategory('all')
    setStatus('all')
    setSort('newest')
    setSearch('')
    setPage(1)
  }

  const filtersConfig = [
    {
      id: 'status',
      label: 'Stock Status',
      value: status,
      onChange: (value) => {
        setStatus(value)
        setPage(1)
      },
      options: [
        { value: 'all', label: 'All stock statuses' },
        { value: 'in_stock', label: 'In Stock' },
        { value: 'out_of_stock', label: 'Out of Stock' },
      ],
    },
    {
      id: 'category',
      label: 'Resource Type',
      value: category,
      onChange: (value) => {
        setCategory(value)
        setPage(1)
      },
      options: categories.map((c) => ({
        value: c.key,
        label: c.count !== undefined ? `${c.label} (${c.count})` : c.label,
      })),
    },
    {
      id: 'sort',
      label: 'Sort',
      value: sort,
      onChange: (value) => {
        setSort(value)
        setPage(1)
      },
      options: [
        { value: 'newest', label: 'Newest First' },
        { value: 'highest_stock', label: 'Highest Stock' },
        { value: 'lowest_stock', label: 'Lowest Stock' },
        { value: 'name_asc', label: 'Name (A-Z)' },
      ],
    },
  ]

  return (
    <main className="ops-page resources-page">
      {/* ResQperation Native Page Header */}
      <PageHeader
        title="Request Types"
        subtitle="Relief goods catalog, stock availability, and emergency dispatch assets"
      />

      {isInitialLoading && <LoadingState />}
      {hasBlockingError && (
        <div style={{ padding: '36px 16px', textAlign: 'center' }}>
          <div className="form-error" role="alert" style={{ maxWidth: '400px', margin: '0 auto 12px' }}>
            {error}
          </div>
        </div>
      )}

      {!isInitialLoading && !hasBlockingError && (
        <>
          {/* Success Notification Banner */}
          {successToast && (
            <div className="ra-success" role="status">
              <CheckCircle2 size={16} style={{ color: '#16a34a', flexShrink: 0 }} />
              <span>{successToast}</span>
            </div>
          )}

          {/* Unified Top Toolbar: Filter (top-left) + Status Pills (right of filter) + Add Request Type (right-aligned) */}
          <div className="req-types-toolbar">
            <div className="req-types-toolbar-left">
              <DataFilterBar
                className="dispatch-inline-filter req-types-inline-filter"
                filters={filtersConfig}
                onReset={handleResetFilters}
              />

              <div className="rr-stat-strip" aria-label="Request types summary">
                <div className="rr-stat-pill" title="Cataloged emergency items">
                  <span className="pill-dot is-blue" />
                  <span className="pill-k">Total Types</span>
                  <span className="pill-v">{Number(summary.total_types ?? items.length).toLocaleString()}</span>
                </div>
                <div className="rr-stat-pill" title="Ready for allocation">
                  <span className="pill-dot is-green" />
                  <span className="pill-k">In Stock</span>
                  <span className="pill-v">{Number(summary.in_stock_count ?? 0).toLocaleString()}</span>
                </div>
                <div className="rr-stat-pill" title="Needs depot replenishment">
                  <span className="pill-dot is-amber" />
                  <span className="pill-k">Out of Stock</span>
                  <span className="pill-v">{Number(summary.out_of_stock_count ?? 0).toLocaleString()}</span>
                </div>
                <div className="rr-stat-pill" title="Depot warehouse stock">
                  <span className="pill-dot is-gray" />
                  <span className="pill-k">Total Units</span>
                  <span className="pill-v">{Number(summary.total_available_units ?? 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="account-management-tabs-actions">
              <button
                type="button"
                className="button review"
                onClick={() => setIsDeclareModalOpen(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Plus size={15} />
                <span>Add Request Type</span>
              </button>
            </div>
          </div>

          {/* Main Content: Single List of Request Types with Status */}
          <section className="panel" aria-label="List of Request Types">
            <div className="panel-head">
              <span className="panel-title">List of Request Types</span>
              <span className="rr-subtle">
                {items.length} of {cardsPagination.total ?? items.length} types
              </span>
            </div>

            {loading && items.length === 0 ? (
              <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                <LoadingState label="Loading request types catalog..." />
              </div>
            ) : error ? (
              <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                <div className="form-error" role="alert" style={{ maxWidth: '400px', margin: '0 auto 12px' }}>
                  {error}
                </div>
              </div>
            ) : items.length === 0 ? (
              <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                <EmptyState
                  title={!isCatalogConnected ? 'TrackingAid Disconnected' : 'No request types found'}
                  message={
                    !isCatalogConnected
                      ? 'No data available because TrackingAid is disconnected. Please connect to the TrackingAid network to view live inventory.'
                      : 'No catalog resources matched your active filters or search query.'
                  }
                />
              </div>
            ) : (
              <div style={{ padding: '16px' }}>
                <div className="req-types-card-grid">
                  {items.map((item, index) => (
                    <RequestTypeCard
                      key={item.id || item.sku || index}
                      item={item}
                      isSelected={Boolean(selectedItem && (selectedItem.id === item.id || (selectedItem.sku && selectedItem.sku === item.sku)))}
                      onSelect={handleSelectItem}
                      onRequestNow={handleRequestNow}
                    />
                  ))}
                </div>
              </div>
            )}

            {cardsPagination.total > cardsPagination.per_page && (
              <div style={{ padding: '12px 18px', borderTop: '1px solid var(--color-border-subtle, #f1f5f9)' }}>
                <PaginationBar
                  meta={cardsPagination}
                  onPageChange={setPage}
                  label="request types"
                />
              </div>
            )}
          </section>
        </>
      )}

      {/* Request Type Details Pop-up Modal */}
      <RequestTypeDetailDrawer
        item={selectedItem}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false)
          setSelectedItem(null)
        }}
        onRequestNow={handleRequestNow}
      />

      {/* Declare New Type Modal */}
      <DeclareRequestTypeModal
        isOpen={isDeclareModalOpen}
        onClose={() => setIsDeclareModalOpen(false)}
        onSuccess={handleDeclareSuccess}
        categories={categories}
      />

      {/* Interactive Resource Request Modal */}
      {isRequestModalOpen && requestModalItem && (
        <RequestResourceModal
          item={requestModalItem}
          isOpen={isRequestModalOpen}
          onClose={() => {
            setIsRequestModalOpen(false)
            setRequestModalItem(null)
          }}
          onSuccess={handleRequestSuccess}
        />
      )}
    </main>
  )
}
