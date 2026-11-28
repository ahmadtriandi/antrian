<?php

namespace App\Http\Controllers;

use App\Services\QueueService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;

class AntrianPageController extends Controller
{
    public function __construct(private QueueService $queue)
    {
    }

    public function client(): View
    {
        return view('antrian.client', ['orgName' => $this->queue->orgName()]);
    }

    public function display(): View
    {
        return view('antrian.display', ['orgName' => $this->queue->orgName()]);
    }

    public function dashboard(): View
    {
        return view('antrian.dashboard', ['orgName' => $this->queue->orgName()]);
    }

    /* ---------------- Login petugas ---------------- */

    public function showLogin(): View|RedirectResponse
    {
        return Auth::check() ? redirect()->route('dashboard') : view('antrian.login', ['orgName' => $this->queue->orgName()]);
    }

    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required'],
        ]);

        if (! Auth::attempt($credentials, $request->boolean('remember'))) {
            return back()->withErrors(['email' => 'Email atau password salah'])->onlyInput('email');
        }

        $request->session()->regenerate();

        return redirect()->intended(route('dashboard'));
    }

    public function logout(Request $request): RedirectResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }
}
