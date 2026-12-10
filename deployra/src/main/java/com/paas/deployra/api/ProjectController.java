package com.paas.deployra.api;

import com.paas.deployra.account.User;
import com.paas.deployra.account.UserRepository;
import com.paas.deployra.common.InvalidRequestException;
import com.paas.deployra.common.NotFoundException;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.Project;
import com.paas.deployra.paas.ProjectRepository;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;

/**
 * Controller quản lý Project (CRUD) theo phân công Người 3 (API REST). Dùng
 * DTO, kiểm tra hạn mức qua EntitlementService, không trả Entity ra ngoài.
 */
@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    public record CreateProjectRequest(String name) {

    }

    public record UpdateProjectRequest(String name) {

    }

    public record ProjectResponse(Long id, String name, Long ownerId, Instant createdAt, int serviceCount) {

        public static ProjectResponse from(Project p, int serviceCount) {
            return new ProjectResponse(
                    p.getId(),
                    p.getName(),
                    p.getOwner() != null ? p.getOwner().getId() : null,
                    p.getCreatedAt(),
                    serviceCount
            );
        }
    }

    public record ServiceSummary(Long id, String name, String slug, String type, String status, Integer port, int memoryMb) {

        public static ServiceSummary from(AppService s) {
            return new ServiceSummary(
                    s.getId(),
                    s.getName(),
                    s.getSlug(),
                    s.getType().name(),
                    s.getStatus().name(),
                    s.getPort(),
                    s.getMemoryMb()
            );
        }
    }

    public record ProjectDetailResponse(Long id, String name, Long ownerId, Instant createdAt, List<ServiceSummary> services) {

        public static ProjectDetailResponse from(Project p, List<AppService> serviceList) {
            return new ProjectDetailResponse(
                    p.getId(),
                    p.getName(),
                    p.getOwner() != null ? p.getOwner().getId() : null,
                    p.getCreatedAt(),
                    serviceList.stream().map(ServiceSummary::from).toList()
            );
        }
    }

    private final ProjectRepository projects;
    private final AppServiceRepository services;
    private final UserRepository users;
    private final EntitlementService entitlements;

    public ProjectController(ProjectRepository projects,
            AppServiceRepository services,
            UserRepository users,
            EntitlementService entitlements) {
        this.projects = projects;
        this.services = services;
        this.users = users;
        this.entitlements = entitlements;
    }

    /**
     * Liệt kê danh sách project của người dùng.
     */
    @GetMapping
    public List<ProjectResponse> list(@AuthenticationPrincipal Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }
        return projects.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId)
                .stream()
                .map(project -> {
                    int count = services.findByProjectIdAndDeletedAtIsNull(project.getId()).size();
                    return ProjectResponse.from(project, count);
                })
                .toList();
    }

    /**
     * Xem thông tin chi tiết của 1 project kèm danh sách services.
     */
    @GetMapping("/{projectId}")
    public ProjectDetailResponse get(
            @PathVariable Long projectId,
            @AuthenticationPrincipal Long userId) {

        Project project = requireOwnedProject(projectId, userId);
        List<AppService> serviceList
                = services.findByProjectIdAndDeletedAtIsNull(project.getId());

        return ProjectDetailResponse.from(project, serviceList);
    }

    /**
     * Tạo mới project.
     */
    @PostMapping
    @Transactional
    public ResponseEntity<ProjectResponse> create(@RequestBody CreateProjectRequest request,
            @AuthenticationPrincipal Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }

        if (request == null || request.name() == null || request.name().isBlank()) {
            throw new InvalidRequestException("Tên project không được để trống");
        }

        User owner = users.findById(userId)
                .filter(user -> Boolean.TRUE.equals(user.getIsActive()))
                .orElseThrow(() -> new ApiUnauthorizedException(
                "Tài khoản không tồn tại hoặc đã bị khóa"));

        entitlements.requireCanCreateProject(userId);

        Project project = new Project();
        project.setName(request.name().trim());
        project.setOwner(owner);

        Project saved = projects.save(project);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ProjectResponse.from(saved, 0));
    }

    /**
     * Cập nhật tên project.
     */
    @PutMapping("/{projectId}")
    @Transactional
    public ProjectResponse update(
            @PathVariable Long projectId,
            @RequestBody UpdateProjectRequest request,
            @AuthenticationPrincipal Long userId) {

        Project project = requireOwnedProject(projectId, userId);

        if (request == null || request.name() == null || request.name().isBlank()) {
            throw new InvalidRequestException("Tên project không được để trống");
        }

        project.setName(request.name().trim());
        Project saved = projects.save(project);

        int count = services.findByProjectIdAndDeletedAtIsNull(saved.getId()).size();
        return ProjectResponse.from(saved, count);
    }

    /**
     * Xóa mềm project (soft delete) và các service bên trong.
     */
    @DeleteMapping("/{projectId}")
    @Transactional
    public ResponseEntity<Void> delete(
            @PathVariable Long projectId,
            @AuthenticationPrincipal Long userId) {

        Project project = requireOwnedProject(projectId, userId);

        Instant now = Instant.now();
        project.setDeletedAt(now);
        projects.save(project);

        for (AppService service : services.findByProjectIdAndDeletedAtIsNull(project.getId())) {
            service.setDeletedAt(now);
            services.save(service);
        }

        return ResponseEntity.noContent().build();
    }

    private Project requireOwnedProject(Long projectId, Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }

        return projects.findByIdAndOwnerIdAndDeletedAtIsNull(projectId, userId)
                .orElseThrow(() -> new NotFoundException(
                "Không tìm thấy project với id: " + projectId));
    }
}
