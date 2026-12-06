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
  const [sort, setSort] = useState('all')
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
        sort: sort === 'all' ? 'newest' : sort,
        search,
      }),
    [page, perPage, category, status, sort, search],
  )

  const { data, error, loading, refresh } = useModuleData(loader)
  const isInitialLoading = loading && !data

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
    setSort('all')
    setSearch('')
    setPage(1)
  }

  const filtersConfig = [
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
        { value: 'all', label: 'Newest First' },
        { value: 'quantity_desc', label: 'Highest Stock' },
        { value: 'name', label: 'Name (A-Z)' },
      ],
    },
  ]

  const totalTypesCount = Number(summary.catalog_total_types ?? summary.total_types ?? items.length)
  const inStockCount = Number(summary.catalog_in_stock ?? summary.in_stock_count ?? 0)
  const outOfStockCount = Number(summary.catalog_out_of_stock ?? summary.out_of_stock_count ?? 0)
  const totalUnitsCount = Number(summary.catalog_total_units ?? summary.total_available_units ?? 0)

  return (
      <main className="ops-page resources-page request-monitoring-page">
        {/* ResQperation Native Page Header */}
        <PageHeader
          title="Request Types"
          subtitle="Relief goods catalog, stock availability, and emergency dispatch assets"
        />

                {/* Unified Rescue Management Header & Status Toggle Behavior */}
                <div className="rm-header">
                  <DataFilterBar
                    className="dispatch-inline-filter rm-filter"
                    filters={filtersConfig}
                    onReset={handleResetFilters}
                    trailing={
                      <div className="rm-status-tabs" aria-label="Filter request types by stock status">
                        <button
                          type="button"
                          className=""
                          title="Show all cataloged request types"
                          onClick={() => {
                            setStatus('all')
                            setPage(1)
                          }}
                        >
                          <span>Total Types</span>
                          <span className="rm-status-count">{totalTypesCount.toLocaleString()}</span>
                        </button>
                        <button
                          type="button"
                          className={status === 'in_stock' ? 'on' : ''}
                          aria-pressed={status === 'in_stock'}
                          title="Filter items in stock"
                          onClick={() => {
                            setStatus((current) => (current === 'in_stock' ? 'all' : 'in_stock'))
                            setPage(1)
                          }}
                        >
                          <span>In Stock</span>
                          <span className="rm-status-count">{inStockCount.toLocaleString()}</span>
                        </button>
                        <button
                          type="button"
                          className={status === 'out_of_stock' ? 'on' : ''}
                          aria-pressed={status === 'out_of_stock'}
                          title="Filter items out of stock"
                          onClick={() => {
                            setStatus((current) => (current === 'out_of_stock' ? 'all' : 'out_of_stock'))
                            setPage(1)
                          }}
                        >
                          <span>Out of Stock</span>
                          <span className="rm-status-count">{outOfStockCount.toLocaleString()}</span>
                        </button>
                        <span className="rm-status-chip" title="Total available units in depot">
                          <span>Total Units</span>
                          <span className="rm-status-count">{totalUnitsCount.toLocaleString()}</span>
                        </span>
                      </div>
          }
        />

                    <button
                      type="button"
                      className="rm-primary-btn"
                      onClick={() => setIsDeclareModalOpen(true)}
                    >
                      <span>Add Request Type</span>
                      <i><Plus size={15} /></i>
                    </button>
                  </div>

                  {/* Success Notification Banner */}
                  {successToast && (
                    <div className="ra-success rm-banner" role="status">
                      <CheckCircle2 size={16} style={{ color: '#16a34a', flexShrink: 0 }} />
                      <span>{successToast}</span>
                    </div>
                  )}

                  {/* Main Content: Scrollable Catalog Cards & Pinned Pagination */}
                  <section className="rm-table-panel" aria-label="List of Request Types">
                    <div className="rm-cards-body">
                      {isInitialLoading || (loading && items.length === 0) ? (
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
          )}
                        </div>

                <PaginationBar
                  reference
                  meta={cardsPagination}
                  onPageChange={setPage}
                  label="request types"
                />
              </section>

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
