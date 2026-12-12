<?php

namespace App\Queries;

use App\Models\DisasterEvent;
use App\Models\EvacuationCenter;
use App\Models\RequestValidation;
use App\Models\ResourceRequest;
use App\Models\ResourceRequestStatus;
use App\Models\ResourceRequestType;
use App\Presenters\ResourceRequestPresenter;
use App\Services\Shared\TrackingAidForwardingService;
use App\Services\Shared\OperationalSequence;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use App\Support\RequestSchema as Schema;
use Illuminate\Support\Str;
use Throwable;

class ResourceRequestQuery
{
    /** @var array<string, int>|null */
    private ?array $statusKeyIds = null;
    public function nextRequestId(): string
    {
        do {
            $id = 'RR-'.now()->format('Y').'-'.strtoupper(Str::random(6));
        } while (ResourceRequest::query()->where('request_id', $id)->exists());

        return $id;
    }

    public function nextTrackingReference(): string
    {
        return app(OperationalSequence::class)->nextTrackingReference();
    }
    private const SOURCES=['evatrack'=>'EvaTrack','field_team'=>'Field team','evacuation_site'=>'Evacuation site','hq_desk'=>'HQ desk','household_mobile'=>'Household mobile','rescuer_mobile'=>'Rescuer mobile','shared_db'=>'EvaTrack request'];
    private const CATEGORIES=['resource'=>'Resource','personnel'=>'Personnel','vehicle'=>'Vehicle / transport'];
    private const STATUSES=['needs_validation'=>'Pending','verified'=>'Validated','forwarded'=>'In Progress','returned'=>'Returned','fulfilled'=>'Completed','cancelled'=>'Cancelled'];
    public function __construct(private ResourceRequestPresenter $presenter,private TrackingAidForwardingService $trackingAid){}
    public function find(string $id):?object{return $this->requestQuery()->where('rr.request_id',$id)->first();}
    public function activeEvent():?object{return DisasterEvent::query()->from('disaster_events as de')->leftJoin('disaster_types as dt','dt.type_id','=','de.type_id')->leftJoin('severity_levels as sl','sl.severity_id','=','de.severity_level_id')->when(Schema::hasColumn('disaster_events','deleted_at'),fn($q)=>$q->whereNull('de.deleted_at'))->whereNull('de.ended_at')->orderByDesc('de.started_at')->select(['de.event_id','de.name','de.started_at','dt.type_name','sl.severity_key','sl.severity_label'])->first();}
    public function list(Request $request):array
    {
        $search=trim((string)$request->query('search',''));$rawStatus=strtolower(trim((string)$request->query('status','all')));$status=in_array($rawStatus,['acknowledged','approved','rejected','delivered'],true)?$rawStatus:$this->presenter->statusKey($rawStatus);$statusId=trim((string)$request->query('status_id',''));$source=$this->presenter->sourceKey((string)$request->query('source','all'));$category=$this->presenter->categoryKey((string)$request->query('category','all'));$purok=trim((string)$request->query('purok','all'));$eventId=trim((string)$request->query('event_id',''));$core=$request->boolean('core');$period=$this->periodKey((string)$request->query('period','week'));$q=$this->requestQuery();
        if($search!=='')$q->where(function($x)use($search):void{$x->where('rr.request_id','like',"%$search%")->orWhere('rr.request_source','like',"%$search%")->orWhere('rr.source_reference','like',"%$search%")->orWhere('rr.requested_by','like',"%$search%")->orWhere('rrt.type_label','like',"%$search%")->orWhere('rr.item_name','like',"%$search%")->orWhere('rr.description','like',"%$search%")->orWhere('ec.name','like',"%$search%")->orWhere('ec.osm_address','like',"%$search%");});
        if($status!=='all'&&$status!=='all_inbound')$this->applyStatusFilter($q,$status);if($statusId!=='')$q->where('rr.status_id',$statusId);if($source!=='all')$q->where('rr.request_source',$source);if($category!=='all')$q->whereRaw("LOWER(REPLACE(REPLACE(COALESCE(rrt.category, ''), ' ', '_'), '-', '_')) = ?", [$category]);if($purok!==''&&$purok!=='all')$q->where(fn($x)=>$x->where('ec.name','like',"%$purok%")->orWhere('ec.osm_address','like',"%$purok%")->orWhere('rr.description','like',"%$purok%")->orWhere('rr.evacuation_center_id','like',"%$purok%"));        if($eventId!==''&&$eventId!=='all')$q->where(fn($x)=>$x->where('rr.source_reference',$eventId)->orWhere('ec_active_event.event_id',$eventId));
        $urgency = strtolower(trim((string) $request->query('urgency', $request->query('priority', 'all'))));
        if (in_array($urgency, ['low', 'medium', 'high', 'critical'], true)) {
            if (Schema::hasColumn('resource_requests', 'urgency_id') && Schema::hasTable('urgency_levels')) {
                $q->where('ul.urgency_key', $urgency);
            } elseif ($urgency !== 'medium') {
                $q->whereRaw('1 = 0');
            }
        }

        if ($request->query('workflow') === 'approval') {
            if ($status === 'all') {
                $q->whereIn('rr.validation_status', ['needs_validation', 'returned']);
            }
        } elseif ($request->query('workflow') === 'monitoring') {
            if ($status === 'all') {
                $q->where(fn ($query) => $query
                    ->whereIn('rrs.status_key', ['acknowledged', 'approved', 'rejected', 'returned', 'delivered'])
                    ->orWhereIn('rr.validation_status', ['verified', 'validated', 'forwarded', 'fulfilled', 'returned', 'rejected']));
            }
        }
        if ($request->query('workflow') === 'monitoring') {
            $q->orderByRaw('COALESCE(rr.updated_at, rr.released_for_tracking_at, rr.created_at) DESC');
        } else {
            $q->orderByRaw("CASE WHEN rr.validation_status = 'needs_validation' THEN 0 WHEN rr.validation_status = 'verified' THEN 1 ELSE 2 END")
                ->orderByDesc('rr.created_at');
        }
        $p=$q->paginate(\App\Http\Requests\ListRequest::clampPerPage($request->query('per_page')));return[$p,$core,$period];
    }
    private function applyStatusFilter($query, string $status): void
    {
        $query->where(function ($q) use ($status): void {
            if ($status === 'acknowledged') {
                $q->where('rrs.status_key', 'acknowledged')
                    ->orWhere(fn ($inner) => $inner->whereNull('rrs.status_key')->whereIn('rr.validation_status', ['verified', 'validated', 'forwarded']));
                return;
            }
            if ($status === 'approved') {
                $q->where('rrs.status_key', 'approved');
                return;
            }
            if ($status === 'rejected') {
                $q->whereIn('rrs.status_key', ['rejected', 'returned'])
                    ->orWhereIn('rr.validation_status', ['rejected', 'returned']);
                return;
            }
            if ($status === 'delivered') {
                $q->where('rrs.status_key', 'delivered')
                    ->orWhere('rr.validation_status', 'fulfilled');
                return;
            }
            if ($status === 'verified') {
                $q->whereIn('rr.validation_status', ['verified', 'validated']);
                return;
            }
            $q->where('rr.validation_status', $status);
            if ($status === 'fulfilled') $q->orWhere('rrs.status_key', 'delivered');
            if ($status === 'returned') $q->orWhereIn('rrs.status_key', ['returned', 'rejected']);
            if ($status === 'cancelled') $q->orWhere('rrs.status_key', 'cancelled');
        });
    }
    private function requestQuery()
    {
        $query = ResourceRequest::query()->from('resource_requests as rr')
            ->leftJoin('resource_request_status as rrs', 'rrs.status_id', '=', 'rr.status_id')
            ->leftJoin('resource_request_types as rrt', 'rrt.type_id', '=', 'rr.resource_type_id')
            ->leftJoin('evacuation_centers as ec', 'ec.evacuation_center_id', '=', 'rr.evacuation_center_id');

        $columns = [
            'rr.*',
            'rrs.status_key as request_status_key',
            'rrs.status_label as request_status_label',
            DB::raw("CASE WHEN rrt.type_key = 'other' AND rr.item_name IS NOT NULL AND rr.item_name <> '' THEN rr.item_name ELSE COALESCE(rrt.type_label, rr.item_name) END as resource_type"),
            'rrt.category as category',
            'ec.name as evacuation_center_name',
            'ec.osm_address as evacuation_center_address',
        ];

        if ($activeEvents = EvacuationCenter::activeEventSubquery()) {
            $query->leftJoinSub($activeEvents, 'ec_active_event', 'ec_active_event.evacuation_center_id', '=', 'ec.evacuation_center_id')
                ->leftJoin('disaster_events as ec_event', 'ec_event.event_id', '=', 'ec_active_event.event_id');
            array_push($columns, 'ec_active_event.event_id as evacuation_event_id', 'ec_event.name as evacuation_event_name', 'ec_event.ended_at as evacuation_event_ended_at', 'ec_event.deleted_at as evacuation_event_deleted_at');
        } else {
            array_push($columns, DB::raw('NULL as evacuation_event_id'), DB::raw('NULL as evacuation_event_name'), DB::raw('NULL as evacuation_event_ended_at'), DB::raw('NULL as evacuation_event_deleted_at'));
        }

        if ($latestVal = ResourceRequest::latestValidationSubquery()) {
            $query->leftJoinSub($latestVal, 'rv_latest', 'rv_latest.request_id', '=', 'rr.request_id');
            array_push($columns, DB::raw('COALESCE(rv_latest.validated_by_user_id, rr.handled_by) as validated_by_user_id'), 'rv_latest.validated_at', 'rv_latest.validation_notes');
        } else {
            array_push($columns, 'rr.handled_by as validated_by_user_id', DB::raw('NULL as validated_at'), DB::raw('NULL as validation_notes'));
        }

        $query->select($columns);

        if (Schema::hasColumn('resource_requests', 'urgency_id') && Schema::hasTable('urgency_levels')) {
            $query->leftJoin('urgency_levels as ul', 'ul.urgency_id', '=', 'rr.urgency_id')
                ->addSelect('ul.urgency_key', 'ul.urgency_label');
        } else {
            $query->addSelect(DB::raw("'medium' as urgency_key"), DB::raw("'Medium' as urgency_label"));
        }

        return $query;
    }
    public function summary(string $period='week'):array{
        $counts=ResourceRequest::query()->select('validation_status',DB::raw('COUNT(*) as total'))->groupBy('validation_status')->pluck('total','validation_status');
        $start=match($period){'month'=>Carbon::now()->startOfMonth(),'year'=>Carbon::now()->startOfYear(),default=>Carbon::now()->startOfWeek()};
        $today=ResourceRequest::query()->whereBetween('released_for_tracking_at',[Carbon::today(),Carbon::today()->endOfDay()])->count();
        $acknowledgedCount = ResourceRequest::query()->from('resource_requests as rr')
            ->leftJoin('resource_request_status as rrs', 'rrs.status_id', '=', 'rr.status_id')
            ->where(fn ($q) => $q->where('rrs.status_key', 'acknowledged')->orWhere(fn ($inner) => $inner->whereNull('rrs.status_key')->whereIn('rr.validation_status', ['verified', 'validated', 'forwarded'])))
            ->count();
        $approvedCount = ResourceRequest::query()->from('resource_requests as rr')
            ->leftJoin('resource_request_status as rrs', 'rrs.status_id', '=', 'rr.status_id')
            ->where('rrs.status_key', 'approved')
            ->count();
        $rejectedCount = ResourceRequest::query()->from('resource_requests as rr')
            ->leftJoin('resource_request_status as rrs', 'rrs.status_id', '=', 'rr.status_id')
            ->where(fn ($q) => $q->whereIn('rrs.status_key', ['rejected', 'returned'])->orWhereIn('rr.validation_status', ['rejected', 'returned']))
            ->count();
        $deliveredCount = ResourceRequest::query()->from('resource_requests as rr')
            ->leftJoin('resource_request_status as rrs', 'rrs.status_id', '=', 'rr.status_id')
            ->where(fn ($q) => $q->where('rrs.status_key', 'delivered')->orWhere('rr.validation_status', 'fulfilled'))
            ->count();
        return[
            'fulfilled'=>(int)($counts['fulfilled']??0),
            'forwarded'=>(int)($counts['forwarded']??0),
            'delivered'=>$deliveredCount,
            'acknowledged_count'=>$acknowledgedCount,
            'approved_count'=>$approvedCount,
            'rejected_count'=>$rejectedCount,
            'delivered_count'=>$deliveredCount,
            'needs_validation'=>(int)($counts['needs_validation']??0),
            'verified'=>(int)(($counts['verified']??0)+($counts['validated']??0)),
            'validated_and_forwarded'=>(int)($counts['verified']??0)+(int)($counts['forwarded']??0),
            'acknowledged'=>$this->trackingAid->acknowledgedRequestCount(),
            'forwarded_today'=>$today,
            'total_requests'=>(int)ResourceRequest::query()->where('created_at','>=',$start)->count(),
            'all_requests_count'=>(int)ResourceRequest::query()->count(),
            'returned'=>(int)($counts['returned']??0),
            'cancelled'=>(int)($counts['cancelled']??0),
            'status_ids'=>$this->statusIds(),
            'rows'=>[
                ['key'=>'needs_validation','label'=>'Needs validation','status_id'=>$this->statusId('needs_validation'),'count'=>(int)($counts['needs_validation']??0)],
                ['key'=>'verified','label'=>'Verified','status_id'=>$this->statusId('verified'),'count'=>(int)(($counts['verified']??0)+($counts['validated']??0))],
                ['key'=>'forwarded','label'=>'Forwarded today','status_id'=>$this->statusId('forwarded'),'count'=>$today],
                ['key'=>'returned','label'=>'Returned','status_id'=>$this->statusId('returned'),'count'=>(int)($counts['returned']??0)],
                ['key'=>'cancelled','label'=>'Cancelled','status_id'=>$this->statusId('cancelled'),'count'=>(int)($counts['cancelled']??0)],
            ]
        ];
    }
    public function coreSummary(array $items,int $total):array{
        $c=collect($items)->countBy(fn($i)=>$i['validation']['key']??'needs_validation');
        return[
            'needs_validation'=>(int)$c->get('needs_validation',0),
            'verified'=>(int)$c->get('verified',0),
            'forwarded_today'=>(int)$c->get('forwarded',0),
            'returned'=>(int)$c->get('returned',0),
            'cancelled'=>(int)$c->get('cancelled',0),
            'total'=>$total,
            'rows'=>[]
        ];
    }
    public function trackingMirror():array{$connection=(string)config('services.trackingaid.connection','trackingaid');try{if(Schema::connection($connection)->hasTable('inventory')){$items=DB::connection($connection)->table('inventory')->whereNull('deleted_at')->orderByDesc('quantity')->orderBy('name')->limit(12)->get(['id','name','category','sku','type','quantity','expiration','storage_location'])->map(fn($i)=>['label'=>$i->name?:'Unnamed resource','source'=>'TrackingAid inventory','status'=>max(0,(int)($i->quantity??0)).' available','detail'=>trim(($i->category?:'Uncategorized').' - '.($i->storage_location?:'No storage location')),'sku'=>$i->sku,'quantity'=>max(0,(int)($i->quantity??0)),'type'=>$i->type,'expiration'=>$i->expiration])->values()->all();return $items?:[['label'=>'No TrackingAid inventory yet','source'=>'TrackingAid inventory','status'=>'0 available','detail'=>'TrackingAid inventory table is reachable but has no resources recorded.']];}}catch(Throwable){}return [];}
    public function validationHistory(string $id):array{if(!Schema::hasTable('request_validations'))return[];return RequestValidation::query()->where('request_id',$id)->orderByDesc('created_at')->limit(8)->get()->map(fn($r)=>['validation_id'=>$r->validation_id,'validation_status'=>$this->presenter->validation($r->validation_status),'validator_user_id'=>$r->validator_user_id,'validation_notes'=>$r->validation_notes,'missing_information'=>$r->missing_information,'duplicate_request_id'=>$r->duplicate_request_id,'validated_at'=>$this->presenter->dateTime($r->validated_at)])->values()->all();}
    public function insertValidation(string $id,string $status,?string $user,?string $notes,?string $missing,?string $duplicate,Carbon $now):void{if(Schema::hasTable('request_validations'))RequestValidation::create(['request_id'=>$id,'validation_status'=>$status,'validator_user_id'=>$user,'validation_notes'=>$notes,'missing_information'=>$missing,'duplicate_request_id'=>$duplicate,'validated_at'=>$now,'created_at'=>$now,'updated_at'=>$now]);}
    public function options():array{return['sources'=>collect(self::SOURCES)->map(fn($label,$key)=>['key'=>$key,'label'=>$label])->values()->all(),'categories'=>$this->categories(),'resource_types'=>$this->resourceTypes(),'statuses'=>collect(self::STATUSES)->map(fn($label,$key)=>['key'=>$key,'label'=>$label,'status_id'=>$this->statusId($key)])->values()->all(),'resource_statuses'=>ResourceRequestStatus::query()->orderBy('status_id')->get(['status_id','status_key','status_label'])->map(fn($row)=>['status_id'=>(int)$row->status_id,'key'=>$row->status_key,'label'=>$row->status_label])->all(),'urgencies'=>$this->urgencies(),'evacuation_centers'=>$this->centers(),'puroks'=>$this->puroks()];}
    private function categories():array
    {
        $categories = collect();
        if (Schema::hasTable('resource_request_types')) {
            $categories = ResourceRequestType::query()
                ->whereNotNull('category')
                ->where('category', '<>', '')
                ->distinct()
                ->orderBy('category')
                ->pluck('category')
                ->map(fn ($category) => [
                    'key' => str_replace([' ', '-'], '_', strtolower(trim((string) $category))),
                    'label' => ucfirst(trim((string) $category)),
                ])
                ->unique('key');
        }

        return $categories
            ->merge(collect(self::CATEGORIES)->map(fn($label,$key)=>['key'=>$key,'label'=>$label]))
            ->unique('key')
            ->values()
            ->all();
    }
    private function resourceTypes():array
    {
        if (! Schema::hasTable('resource_request_types')) {
            return [];
        }

        return ResourceRequestType::query()
            ->orderBy('type_label')
            ->orderBy('type_id')
            ->get(['type_id','type_key','type_label','category'])
            ->map(fn (ResourceRequestType $type) => [
                'type_id' => (int) $type->type_id,
                'type_key' => $type->type_key,
                'type_label' => $type->type_label,
                'category' => $type->category,
            ])
            ->all();
    }
    public function defaultUrgencyId():?int
    {
        if(!Schema::hasTable('urgency_levels'))return null;
        $id=DB::table('urgency_levels')->where('urgency_key','medium')->value('urgency_id');
        if($id)return(int)$id;
        $id=DB::table('urgency_levels')->orderBy('urgency_id')->value('urgency_id');
        return$id?(int)$id:null;
    }
    private function urgencies():array
    {
        if(!Schema::hasTable('urgency_levels'))return[];
        return DB::table('urgency_levels')->orderBy('urgency_id')->get(['urgency_id','urgency_key','urgency_label'])->map(fn($urgency)=>['urgency_id'=>(int)$urgency->urgency_id,'key'=>$urgency->urgency_key,'label'=>$urgency->urgency_label?:ucfirst((string)$urgency->urgency_key)])->values()->all();
    }
    private function centers(): array
    {
        $query = EvacuationCenter::query()
            ->from('evacuation_centers as ec')
            ->when(Schema::hasColumn('evacuation_centers', 'deleted_at'), fn ($q) => $q->whereNull('ec.deleted_at'))
            ->orderBy('ec.name');

        if ($activeEvents = EvacuationCenter::activeEventSubquery()) {
            $query->leftJoinSub($activeEvents, 'ec_active_event', 'ec_active_event.evacuation_center_id', '=', 'ec.evacuation_center_id')
                ->leftJoin('disaster_events as de', 'de.event_id', '=', 'ec_active_event.event_id');
            $rows = $query->get(['ec.evacuation_center_id', 'ec.name', 'ec.osm_address', 'ec_active_event.event_id as current_event_id', 'de.name as current_event_name', 'de.ended_at as current_event_ended_at', 'de.deleted_at as current_event_deleted_at']);
        } else {
            $rows = $query->get(['ec.evacuation_center_id', 'ec.name', 'ec.osm_address', DB::raw('NULL as current_event_id'), DB::raw('NULL as current_event_name'), DB::raw('NULL as current_event_ended_at'), DB::raw('NULL as current_event_deleted_at')]);
        }

        return $rows->map(fn ($r) => [
            'evacuation_center_id' => $r->evacuation_center_id,
            'name' => $r->name ?: $r->evacuation_center_id,
            'address' => $r->osm_address,
            'current_event_id' => $this->presenter->evacuationEventStatus($r->current_event_id, $r->current_event_ended_at, $r->current_event_deleted_at) === 'active' ? $r->current_event_id : null,
            'current_event_name' => $this->presenter->evacuationEventStatus($r->current_event_id, $r->current_event_ended_at, $r->current_event_deleted_at) === 'active' ? $r->current_event_name : null,
            'current_event_status' => $this->presenter->evacuationEventStatus($r->current_event_id, $r->current_event_ended_at, $r->current_event_deleted_at),
        ])->values()->all();
    }
    private function puroks():array{return DB::table('sitios')->whereNotNull('sitio_name')->where('sitio_name','<>','')->select('sitio_name')->distinct()->orderBy('sitio_name')->pluck('sitio_name')->values()->all();}
    public function statusId(string $status): ?int
    {
        $key = match ($this->presenter->statusKey($status)) {
            'verified', 'forwarded' => 'acknowledged',
            'returned' => 'returned',
            'cancelled' => 'cancelled',
            'fulfilled' => 'delivered',
            default => 'pending',
        };
        $this->statusKeyIds ??= ResourceRequestStatus::query()->pluck('status_id', 'status_key')->map(fn ($id) => (int) $id)->all();
        if (isset($this->statusKeyIds[$key])) {
            return $this->statusKeyIds[$key];
        }
        if ($key === 'acknowledged' && isset($this->statusKeyIds['approved'])) {
            return $this->statusKeyIds['approved'];
        }
        if (in_array($key, ['returned', 'cancelled'], true) && isset($this->statusKeyIds['rejected'])) {
            return $this->statusKeyIds['rejected'];
        }
        return null;
    }
    private function statusIds():array{return['needs_validation'=>$this->statusId('needs_validation'),'verified'=>$this->statusId('verified'),'forwarded'=>$this->statusId('forwarded'),'returned'=>$this->statusId('returned'),'fulfilled'=>$this->statusId('fulfilled'),'cancelled'=>$this->statusId('cancelled')];}
    private function periodKey(string $p):string{return in_array(strtolower(trim($p)),['week','month','year'],true)?strtolower(trim($p)):'week';}
}



