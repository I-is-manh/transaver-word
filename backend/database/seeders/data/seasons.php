<?php

/*
| Bản sao seasons.events trong brand/themes/themes.json (chép tay, backend không đọc file ngoài backend/ lúc chạy).
| Sửa ngày dịp lễ: sửa ở themes.json trước, chép lại vào đây, rồi chạy SeasonalEventSeeder (upsert theo key).
|
| rule = fixed: start/end dạng MM-DD, lặp lại mỗi năm.
| rule = lunar: anchor_dates[năm] là ngày chính (mùng 1 Tết, rằm tháng 8); dịp kéo dài
|   từ anchor − days_before tới anchor + days_after (gồm hai đầu).
*/

return [
    [
        'theme' => 'tet',
        'name' => 'Tết Nguyên Đán',
        'rule' => 'lunar',
        'days_before' => 7,
        'days_after' => 5,
        'anchor_dates' => [
            '2026' => '2026-02-17',
            '2027' => '2027-02-06',
            '2028' => '2028-01-26',
            '2029' => '2029-02-13',
            '2030' => '2030-02-03',
        ],
        'greeting' => 'Chúc mừng năm mới! Học thêm từ mới, đón năm mới thật vui.',
    ],
    [
        'theme' => 'mid-autumn',
        'name' => 'Tết Trung Thu',
        'rule' => 'lunar',
        'days_before' => 5,
        'days_after' => 1,
        'anchor_dates' => [
            '2026' => '2026-09-25',
            '2027' => '2027-09-15',
            '2028' => '2028-10-03',
            '2029' => '2029-09-22',
            '2030' => '2030-09-12',
        ],
        'greeting' => 'Trung thu vui vẻ! Thắp đèn lồng bằng những từ bạn đã thuộc.',
    ],
    [
        'theme' => 'halloween',
        'name' => 'Halloween',
        'rule' => 'fixed',
        'start' => '10-25',
        'end' => '11-01',
        'greeting' => 'Happy Halloween! Mỗi từ thuộc là một viên kẹo.',
    ],
    [
        'theme' => 'teachers-day',
        'name' => 'Ngày Nhà giáo Việt Nam',
        'rule' => 'fixed',
        'start' => '11-17',
        'end' => '11-21',
        'greeting' => 'Tri ân thầy cô nhân ngày 20/11.',
    ],
    [
        'theme' => 'christmas',
        'name' => 'Giáng Sinh',
        'rule' => 'fixed',
        'start' => '12-18',
        'end' => '12-26',
        'greeting' => 'Giáng sinh an lành! Tặng mình một buổi ôn bài nhé.',
    ],
];
