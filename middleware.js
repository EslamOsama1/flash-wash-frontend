import { NextResponse } from 'next/server';

export function middleware(request) {
    const { pathname } = request.nextUrl;

    const adminToken =
        request.cookies.get('adminToken')?.value;

    const workerToken =
        request.cookies.get('workerToken')?.value;

    // =========================
    // ADMIN PROTECTION
    // =========================

    if (
        pathname.startsWith('/admin') &&
        pathname !== '/admin/login'
    ) {
        if (!adminToken) {
            return NextResponse.redirect(
                new URL('/admin/login', request.url)
            );
        }
    }

    // If admin is already logged in
    if (
        pathname === '/admin/login' &&
        adminToken
    ) {
        return NextResponse.redirect(
            new URL('/admin', request.url)
        );
    }

    // =========================
    // WORKER PROTECTION
    // =========================

    if (
        pathname.startsWith('/worker') &&
        pathname !== '/worker/login'
    ) {
        if (!workerToken) {
            return NextResponse.redirect(
                new URL('/worker/login', request.url)
            );
        }
    }
    // Login must remain reachable with a stale or partial session.
    return NextResponse.next();
}

export const config = {
    matcher: [
        '/admin/:path*',
        '/worker/:path*',
    ],
};