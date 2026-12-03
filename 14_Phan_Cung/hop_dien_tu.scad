// Kích thước mm. Đo bo thật và chỉnh trước khi xuất STL.
$fn = 48;
width = 86;
depth = 62;
height = 32;
wall = 2.4;
board_dx = 54;
board_dy = 34;

module board_posts() {
    for (x = [width/2 - board_dx/2, width/2 + board_dx/2])
        for (y = [depth/2 - board_dy/2, depth/2 + board_dy/2])
            translate([x, y, wall]) difference() {
                cylinder(d = 6, h = 4);
                cylinder(d = 2.4, h = 4.1);
            }
}

module body() {
    difference() {
        union() {
            cube([width, depth, height]);
            for (x = [-7, width - 2])
                translate([x, depth/2 - 7, 0]) cube([9, 14, wall]);
        }
        translate([wall, wall, wall]) cube([width - 2*wall, depth - 2*wall, height]);
        translate([width/2 - 11, -0.1, 13]) cube([22, wall + 1, 11]);
        translate([width - wall - 0.5, depth/2 - 7, 9]) cube([wall + 1, 14, 9]);
        for (x = [-3.5, width + 3.5])
            translate([x, depth/2, -0.1]) cylinder(d = 3.5, h = wall + 0.2);
    }
    board_posts();
}

module lid() {
    clearance = 0.35;
    inset = wall + clearance;
    cube([width, depth, wall]);
    translate([inset, inset, wall]) difference() {
        cube([width - 2*inset, depth - 2*inset, 2]);
        translate([1.4, 1.4, -0.1]) cube([width - 2*inset - 2.8, depth - 2*inset - 2.8, 2.2]);
    }
}

body();
translate([0, depth + 10, 0]) lid();
