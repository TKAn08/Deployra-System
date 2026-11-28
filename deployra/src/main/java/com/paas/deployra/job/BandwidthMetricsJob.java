/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package com.paas.deployra.job;

/**
 *
 * @author ADMIN
 */
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.BandwidthUsageService;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(name = "deployra.bandwidth.metrics-url")
public class BandwidthMetricsJob {

    private static final Pattern METRIC = Pattern.compile(
            "^traefik_router_responses_bytes_total\\{([^}]*)}\\s+(\\S+)(?:\\s+.*)?$");

    private static final Pattern ROUTER = Pattern.compile(
            "(?:^|,)router=\"deployra-([^\"]+)@docker\"(?:,|$)");

    private final AppServiceRepository appServiceRepository;
    private final BandwidthUsageService bandwidthUsageService;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    private final Map<String, Long> previousCounters = new HashMap<>();

    @Value("${deployra.bandwidth.metrics-url}")
    private String metricsUrl;

    @Scheduled(fixedDelay = 60_000)
    public void collect() {
        HttpRequest request = HttpRequest.newBuilder(URI.create(metricsUrl))
                .timeout(Duration.ofSeconds(5))
                .GET()
                .build();

        try {
            HttpResponse<String> response = httpClient.send(
                    request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() != 200) {
                log.warn("Traefik trả HTTP {} khi đọc metrics", response.statusCode());
                return;
            }

            response.body().lines().forEach(this::recordLine);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (IOException e) {
            log.warn("Không đọc được metrics Traefik", e);
        }
    }

    private void recordLine(String line) {
        Matcher metric = METRIC.matcher(line);
        if (!metric.matches()) {
            return;
        }

        String labels = metric.group(1);
        Matcher router = ROUTER.matcher(labels);
        if (!router.find()) {
            return;
        }

        Optional<AppService> foundService = appServiceRepository.findBySlug(router.group(1))
                .filter(service -> service.getDeletedAt() == null);
        if (foundService.isEmpty()) {
            return;
        }

        long current = new BigDecimal(metric.group(2)).longValueExact();
        Long previous = previousCounters.get(labels);

        if (previous != null) {
            long delta = current >= previous ? current - previous : current;
            bandwidthUsageService.recordBytesOut(foundService.get().getId(), delta);
        }

        previousCounters.put(labels, current);
    }
}
