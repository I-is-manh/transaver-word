<?php

/*
| Danh sách theme và giá đổi điểm (contract mục 6.5). Server là nguồn đúng cho giá và nhóm.
| id và name khớp brand/themes/themes.json.
|
| tier: free (dùng ngay) · premium (mở bằng điểm học) · seasonal (không chọn được, tự bật trong dịp).
| Thứ tự trong file là thứ tự trả về trong nhóm (premium còn được sắp theo giá tăng dần khi trả ra).
*/

return [

    'default' => 'teal',

    'themes' => [
        ['id' => 'teal', 'name' => 'Teal Mực', 'tier' => 'free', 'price_points' => 0],
        ['id' => 'sea', 'name' => 'Biển Đêm', 'tier' => 'free', 'price_points' => 0],
        ['id' => 'mist', 'name' => 'Sương Sớm', 'tier' => 'free', 'price_points' => 0],

        ['id' => 'grid', 'name' => 'Giấy Kẻ Ô', 'tier' => 'premium', 'price_points' => 30],
        ['id' => 'ocean', 'name' => 'Đại Dương', 'tier' => 'premium', 'price_points' => 40],
        ['id' => 'autumn', 'name' => 'Mùa Thu', 'tier' => 'premium', 'price_points' => 50],
        ['id' => 'sakura', 'name' => 'Anh Đào', 'tier' => 'premium', 'price_points' => 50],
        ['id' => 'firefly', 'name' => 'Đom Đóm', 'tier' => 'premium', 'price_points' => 60],
        ['id' => 'starry', 'name' => 'Đêm Sao', 'tier' => 'premium', 'price_points' => 70],
        ['id' => 'map', 'name' => 'Bản Đồ Cổ', 'tier' => 'premium', 'price_points' => 80],

        ['id' => 'tet', 'name' => 'Tết Nguyên Đán', 'tier' => 'seasonal', 'price_points' => 0],
        ['id' => 'mid-autumn', 'name' => 'Trung Thu', 'tier' => 'seasonal', 'price_points' => 0],
        ['id' => 'halloween', 'name' => 'Halloween', 'tier' => 'seasonal', 'price_points' => 0],
        ['id' => 'teachers-day', 'name' => 'Ngày Nhà giáo', 'tier' => 'seasonal', 'price_points' => 0],
        ['id' => 'christmas', 'name' => 'Giáng Sinh', 'tier' => 'seasonal', 'price_points' => 0],
    ],

    // Năm sinh dòng seasonal_events (SeasonalEventSeeder). Dịp âm lịch cần anchor_dates cho từng năm.
    'season_years' => [2026, 2030],
];
