<?php

use App\Http\Controllers\AntrianPageController;
use App\Http\Controllers\Api\AdminQueueController;
use App\Http\Controllers\Api\ParticipantController;
use App\Http\Controllers\Api\PublicQueueController;
use App\Http\Controllers\ReportController;
use Illuminate\Support\Facades\Route;

/*
| Halaman
*/
Route::get('/', [AntrianPageController::class, 'client'])->name('client');
Route::get('/display', [AntrianPageController::class, 'display'])->name('display');

Route::get('/login', [AntrianPageController::class, 'showLogin'])->name('login');
Route::post('/login', [AntrianPageController::class, 'login'])->middleware('throttle:10,1');
Route::post('/logout', [AntrianPageController::class, 'logout'])->name('logout');

Route::get('/dashboard', [AntrianPageController::class, 'dashboard'])->middleware('auth')->name('dashboard');

Route::middleware('auth')->group(function () {
    Route::get('/reports', [ReportController::class, 'index'])->name('reports');
    Route::get('/reports/export', [ReportController::class, 'export'])->name('reports.export');
    Route::get('/api/admin/reports', [ReportController::class, 'data']);
});

/*
| API publik (client & layar TV)
*/
Route::prefix('api')->group(function () {
    Route::get('/state', [PublicQueueController::class, 'state']);
    Route::post('/check-nip', [PublicQueueController::class, 'check'])->middleware('throttle:30,1');
    Route::post('/tickets', [PublicQueueController::class, 'store'])->middleware('throttle:20,1');
    Route::get('/tickets/{ticket:uuid}', [PublicQueueController::class, 'show']);
});

/*
| API petugas (wajib login)
*/
Route::prefix('api/admin')->middleware('auth')->controller(AdminQueueController::class)->group(function () {
    Route::post('/counters/{counter}/next', 'next');
    Route::post('/counters/{counter}/recall', 'recall');
    Route::post('/counters/{counter}/finish', 'finish');
    Route::post('/counters/{counter}/skip', 'skip');
    Route::post('/tickets/{ticket}/call', 'callTicket');
    Route::post('/tickets/{ticket}/mark-skipped', 'markSkipped');

    Route::post('/counters', 'storeCounter');
    Route::put('/counters/{counter}', 'updateCounter');
    Route::delete('/counters/{counter}', 'destroyCounter');

    Route::post('/services', 'storeService');
    Route::delete('/services/{service}', 'destroyService');

    Route::put('/settings', 'updateSettings');
    Route::post('/reset', 'reset');
});

/*
| Peserta (wajib login)
*/
Route::prefix('api/admin/participants')->middleware('auth')->controller(ParticipantController::class)->group(function () {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::post('/import', 'import');
    Route::get('/people', 'people');
    Route::post('/delete-all', 'destroyAll');
    Route::delete('/{participant}', 'destroy');
});
