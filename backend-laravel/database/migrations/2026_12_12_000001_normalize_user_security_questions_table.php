<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('users')) {
            return;
        }

        // 1. Create normalized user_security_questions table (1:N from users)
        if (! Schema::hasTable('user_security_questions')) {
            $isMysql = DB::getDriverName() === 'mysql';

            Schema::create('user_security_questions', function (Blueprint $table) use ($isMysql): void {
                if ($isMysql) {
                    $table->charset = 'utf8mb4';
                    $table->collation = 'utf8mb4_0900_ai_ci';
                }

                $table->id();
                $table->string('user_id', 255);
                $table->unsignedTinyInteger('position');
                $table->string('question_key', 100);
                $table->string('answer_hash', 255);
                $table->timestamps();

                $table->unique(['user_id', 'position'], 'uk_user_security_questions_user_position');
                $table->unique(['user_id', 'question_key'], 'uk_user_security_questions_user_question');
                $table->index('user_id', 'idx_user_security_questions_user');

                if (Schema::hasColumn('users', 'user_id')) {
                    $table->foreign('user_id', 'fk_user_security_questions_user')
                        ->references('user_id')
                        ->on('users')
                        ->cascadeOnDelete()
                        ->cascadeOnUpdate();
                }
            });
        }

        // 2. Backfill any existing security_question_1/2 rows before dropping legacy columns
        $hasLegacyColumns = Schema::hasColumn('users', 'security_question_1')
            && Schema::hasColumn('users', 'security_answer_1')
            && Schema::hasColumn('users', 'security_question_2')
            && Schema::hasColumn('users', 'security_answer_2');

        if ($hasLegacyColumns) {
            $idColumn = Schema::hasColumn('users', 'user_id') ? 'user_id' : 'id';
            $legacyRows = DB::table('users')
                ->where(function ($q): void {
                    $q->whereNotNull('security_question_1')
                        ->orWhereNotNull('security_question_2');
                })
                ->get([
                    $idColumn,
                    'security_question_1',
                    'security_answer_1',
                    'security_question_2',
                    'security_answer_2',
                ]);

            $now = now();
            foreach ($legacyRows as $row) {
                $uid = (string) $row->{$idColumn};
                foreach ([1, 2] as $pos) {
                    $qCol = "security_question_{$pos}";
                    $aCol = "security_answer_{$pos}";
                    if (! empty($row->{$qCol}) && ! empty($row->{$aCol})) {
                        DB::table('user_security_questions')->updateOrInsert(
                            ['user_id' => $uid, 'position' => $pos],
                            [
                                'question_key' => $row->{$qCol},
                                'answer_hash'  => $row->{$aCol},
                                'created_at'   => $now,
                                'updated_at'   => $now,
                            ]
                        );
                    }
                }
            }
        }

        // 3. Drop repeating-group columns from users (keeps password_changed_at)
        $columnsToDrop = array_values(array_filter(
            ['security_question_1', 'security_answer_1', 'security_question_2', 'security_answer_2'],
            fn (string $col): bool => Schema::hasColumn('users', $col)
        ));

        if (! empty($columnsToDrop)) {
            Schema::table('users', function (Blueprint $table) use ($columnsToDrop): void {
                $table->dropColumn($columnsToDrop);
            });
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('users')) {
            return;
        }

        Schema::table('users', function (Blueprint $table): void {
            if (! Schema::hasColumn('users', 'security_question_1')) {
                $table->string('security_question_1', 100)->nullable();
            }
            if (! Schema::hasColumn('users', 'security_answer_1')) {
                $table->string('security_answer_1', 255)->nullable();
            }
            if (! Schema::hasColumn('users', 'security_question_2')) {
                $table->string('security_question_2', 100)->nullable();
            }
            if (! Schema::hasColumn('users', 'security_answer_2')) {
                $table->string('security_answer_2', 255)->nullable();
            }
        });

        if (Schema::hasTable('user_security_questions')) {
            $idColumn = Schema::hasColumn('users', 'user_id') ? 'user_id' : 'id';
            $rows = DB::table('user_security_questions')
                ->whereIn('position', [1, 2])
                ->get(['user_id', 'position', 'question_key', 'answer_hash']);

            foreach ($rows->groupBy('user_id') as $userId => $items) {
                $updates = [];
                foreach ($items as $item) {
                    $updates["security_question_{$item->position}"] = $item->question_key;
                    $updates["security_answer_{$item->position}"] = $item->answer_hash;
                }
                if (! empty($updates)) {
                    DB::table('users')->where($idColumn, $userId)->update($updates);
                }
            }

            Schema::dropIfExists('user_security_questions');
        }
    }
};
