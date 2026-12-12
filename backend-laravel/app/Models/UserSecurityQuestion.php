<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserSecurityQuestion extends Model
{
    protected $table = 'user_security_questions';

    protected $fillable = [
        'user_id',
        'position',
        'question_key',
        'answer_hash',
    ];

    protected $hidden = [
        'answer_hash',
    ];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id', 'user_id');
    }
}
